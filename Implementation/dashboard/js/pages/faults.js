// Faults page (Figma "Faults", simplified list). Owner: Caleb.
// Lists what is wrong right now, from recorded values only (C-021): e-stop, safety filter, data ages and
// timestamp delay recorded by the safety filter, /diagnostics levels, collision monitor and Ouster telemetry.
// Also topic rates measured by the bridge (lib/rates.js, calculated, not recorded), same rule as the Sensors table.
// Thresholds come from the Fault settings on the Settings page; they only decide when a recorded value is
// listed and its colour. Below: fault history (start/clear of each fault, plus /rosout WARN and above).
// Tracking runs from app start, so "Since" and the history stay right while you are on other pages.

import { cavs, state, onEvents, estopLatched } from "../state.js";
import { getSetting, onSettingChange } from "../settings.js";
import { TOPIC_ROWS, rateCheck } from "../lib/rates.js";
import { clock, ms, num, escapeHtml, componentName, problemText, safetyReasons, DIAG_LEVEL, ARBITER_MODE, COLLISION_ACTION } from "../lib/format.js";

const CRIT = { level: "CRITICAL", tone: "bad" };
const WARN = { level: "WARNING", tone: "warn" };
const MAX_HISTORY = 500;

/** Recorded seconds shown in ms under 1 s, otherwise in s (unit change only). */
const secs = (v) => (v != null && v >= 1 ? num(v, 2, "s") : ms(v));

// ---------------------------------------------------------------- tracker (module level: runs on every page)
const active = new Map();       // key -> { key, level, tone, source, what, value, limit, since }
let history = [];               // { stamp, label, tone, source, msg }, newest first
let clearedAfter = null;        // bag time of the last "Clear" on this page (history only; the shared log is untouched)
const listeners = new Set();
const notify = () => listeners.forEach((fn) => fn());

/** Active faults, worst (CRITICAL) first; the "System check" summary (mtx_nav2/web_ui) last within its level, since
 *  it repeats the others. Used by the header alert in app.js (`alert` is its wording, when set). */
const rank = (f) => (f.tone === "bad" ? 0 : 2) + (f.key === "diag:mtx_nav2/web_ui" ? 1 : 0);
export const getActiveFaults = () => [...active.values()].sort((a, b) => rank(a) - rank(b));
/** Call fn whenever the active faults or history change. Returns an unsubscribe function. */
export const onFaultsChange = (fn) => { listeners.add(fn); return () => listeners.delete(fn); };

/** Recorded stamp, or the bag clock when the message has none (or uses a sensor's own clock). */
const when = (stamp) => (stamp != null && stamp >= 1e9 ? stamp : state.bagTime);

function current() {
  const out = [];
  const add = (key, sev, source, what, value, limit, stamp) => out.push({ key, ...sev, source, what, value, limit, stamp: when(stamp) });

  // e-stop latched (same rule as the header pill: state.js estopLatched)
  if (estopLatched()) {
    const arb = cavs.latest("/mtx/arbiter_status");
    if (state.estop) add("estop", CRIT, "/mtx/estop", "E-stop latched", "data=true", "data=false");
    else add("estop", CRIT, "/mtx/arbiter_status", "E-stop latched",
      `estop=${arb.estop} · mode=${arb.mode} (${ARBITER_MODE[arb.mode] ?? "?"})`, "estop=false, not ESTOP", arb.stamp);
  }

  // safety filter: recorded data ages, timestamp delay and ok flag
  const vf = cavs.latest("/mtx/velocity_filter/status");
  if (vf) {
    const noMsg = getSetting("faultNoMessageMs"), delay = getSetting("faultDelayMs");
    for (const [field, name] of [["lidar_age_s", "LiDAR"], ["odom_age_s", "Odometry"], ["cmd_age_s", "Drive command"], ["tf_age_s", "TF"]]) {
      const v = vf[field];
      if (v != null && v >= 0 && v * 1000 > noMsg)
        add("age:" + field, CRIT, "/mtx/velocity_filter/status", `${name}: no message`, `${field} = ${secs(v)}`, `≤ ${noMsg} ms`, vf.stamp);
    }
    if (vf.clock_offset_s != null && vf.clock_offset_s * 1000 > delay)
      add("delay", WARN, "/mtx/velocity_filter/status", "Timestamp delay", `clock_offset_s = ${secs(vf.clock_offset_s)}`, `≤ ${delay} ms`, vf.stamp);
    if (!vf.ok && getSetting("faultSafetyFalse"))
      add("safety", WARN, "/mtx/velocity_filter/status", "Safety filter holding",
          `ok=false · ${safetyReasons(vf.inhibit_reasons) || "no reason recorded"}`, "ok=true", vf.stamp);
  }

  // /diagnostics: every status above OK (1 WARN, 2 ERROR, 3 STALE)
  for (const s of Object.values(state.diagnostics)) {
    if (!(s.level > 0)) continue;
    add("diag:" + s.name, s.level >= 2 ? CRIT : WARN, "/diagnostics", componentName(s.name),
        `${DIAG_LEVEL[s.level] || s.level} · ${s.message || "(no message)"}`, "OK", s.stamp);
    out.at(-1).alert = `${componentName(s.name)}: ${problemText({ ...s, message: s.message || "" })}`;   // header wording
  }

  // collision monitor acting (1 stop, 2 slowdown, 3 approach, 4 limit)
  const cm = cavs.latest("/mtx/nav/collision_monitor_state");
  if (cm && cm.action_type) add("collision", cm.action_type === 1 ? CRIT : WARN, "/mtx/nav/collision_monitor_state", "Collision monitor",
    `action_type=${cm.action_type} (${COLLISION_ACTION[cm.action_type] ?? "?"})${cm.polygon_name ? " · " + cm.polygon_name : ""}`, "0 (none)", cm.stamp);

  // topic rates measured by the bridge (lib/rates.js, same rule and colours as the Sensors table)
  for (const [topic, exp] of TOPIC_ROWS) {
    const { st, neverArrived, crit, lowRate, slow, redMs } = rateCheck(topic, exp);
    const fault = (key, sev, what, value, limit) => { add(key + topic, sev, topic, what, value, limit); out.at(-1).alert = `${topic}: ${what.toLowerCase()}`; };
    if (crit) fault("rate:", CRIT, "No message", neverArrived ? "no message received" : `last message ${secs(st.lastMsgS)} ago`, `≤ ${Math.round(redMs)} ms`);
    else if (lowRate) fault("rate:", WARN, "Low message rate", `${num(st.hz, 2, "Hz")} (expected ${exp} Hz)`, `≥ ${getSetting("faultRatePct")} %`);
    if (slow) fault("stamp:", WARN, "Timestamp delay", `stamp delay ${secs(st.delayS)}`, `≤ ${getSetting("faultDelayMs")} ms`);
  }

  // Ouster LiDAR telemetry
  const ot = cavs.latest("/ouster/telemetry");
  if (ot?.thermal_shutdown) add("thermal", CRIT, "/ouster/telemetry", "LiDAR thermal shutdown imminent",
    `thermal_shutdown=${ot.thermal_shutdown} · countdown ${ot.countdown_thermal_shutdown}`, "0 (normal)", ot.stamp);
  if (ot?.shot_limiting) add("shot", WARN, "/ouster/telemetry", "LiDAR shot limiting",
    `shot_limiting=${ot.shot_limiting} · countdown ${ot.countdown_shot_limiting}`, "0 (normal)", ot.stamp);
  return out;
}

function evaluate() {
  const now = current(), seen = new Set();
  let changed = false;
  for (const f of now) {
    seen.add(f.key);
    const was = active.get(f.key);
    if (!was || was.level !== f.level) {
      history.unshift({ stamp: f.stamp, label: f.level, tone: f.tone, source: f.source, msg: `${f.what}: ${f.value}` });
      active.set(f.key, { ...f, since: was ? was.since : f.stamp });
      changed = true;
    } else if (was.value !== f.value) { active.set(f.key, { ...f, since: was.since }); changed = true; }
  }
  for (const [key, f] of active) {
    if (seen.has(key)) continue;
    history.unshift({ stamp: state.bagTime, label: "CLEARED", tone: "ok", source: f.source, msg: f.what });
    active.delete(key);
    changed = true;
  }
  if (history.length > MAX_HISTORY) history.length = MAX_HISTORY;
  if (changed) notify();
}

for (const t of ["/mtx/estop", "/mtx/arbiter_status", "/mtx/velocity_filter/status", "/diagnostics",
                 "/mtx/nav/collision_monitor_state", "/ouster/telemetry"]) cavs.on(t, evaluate);
cavs.onTopicRates(evaluate);                               // once a second
onSettingChange((key) => key.startsWith("fault") && evaluate());
onEvents(notify);                                          // /rosout lines come from the shared event log
cavs.onRestart(() => { active.clear(); history = []; clearedAfter = null; notify(); });

/** /rosout WARN, ERROR and FATAL lines from the shared event log (state.js), as history rows. */
function rosoutRows() {
  return state.events.filter((e) => ["WARN", "ERROR", "FATAL"].includes(e.label) && !["estop", "collision_monitor"].includes(e.node))
    .map((e) => ({ stamp: e.stamp, label: e.label, tone: e.tone, source: e.node, msg: e.msg }));
}

// ---------------------------------------------------------------- page
const CSS = `
.faults { flex: 1; min-height: 0; display: grid; grid-template-rows: fit-content(55%) minmax(0, 1fr); gap: 14px; }
.faults .panel { min-height: 0; }
.faults .rows { overflow-y: auto; min-height: 0; }
.faults .fr { display: grid; grid-template-columns: 96px 82px 230px minmax(0, 1fr) minmax(0, 1.2fr) 110px; gap: 10px; align-items: center;
              font-size: 14px; padding: 9px 4px; border-bottom: 1.5px solid var(--rule); }
.faults .fr.head { font-size: 12px; font-weight: 700; color: var(--mute); text-transform: uppercase; letter-spacing: .03em; padding-top: 2px; }
.faults .fr.crit { background: var(--bad-bg); } .faults .fr.warnrow { background: var(--warn-bg); }
.faults .fr > span { overflow: hidden; text-overflow: ellipsis; white-space: nowrap; }
.faults .fr .what { font-weight: 600; }
.faults .hr { display: grid; grid-template-columns: 82px 82px 200px minmax(0, 1fr); gap: 10px; align-items: center;
              font-size: 13.5px; padding: 7px 4px; border-bottom: 1.5px solid var(--rule); }
.faults .hr.head { font-size: 12px; font-weight: 700; color: var(--mute); text-transform: uppercase; letter-spacing: .03em; padding-top: 2px; }
.faults .hr > span { overflow: hidden; text-overflow: ellipsis; white-space: nowrap; }
.faults .lv { justify-self: start; }
.faults .note { font-size: 12.5px; color: var(--mute); margin: 8px 4px 0; flex: none; }
.faults .btn.confirm { border-color: var(--bad); color: var(--bad); background: var(--bad-bg); }
`;

const TEMPLATE = `
<style>${CSS}</style>
<div class="faults">
  <section class="panel"><h3><span>⚠ ACTIVE FAULTS</span></h3>
    <div class="fr head"><span>Level</span><span>Since</span><span>Source</span><span>Fault</span><span>Recorded value</span><span>Limit</span></div>
    <div class="rows" id="active"></div>
    <div class="note" id="limits"></div>
  </section>
  <section class="panel"><h3><span>☰ FAULT HISTORY</span><span class="actions"><button class="btn" id="clear">Clear</button></span></h3>
    <div class="hr head"><span>Time</span><span>Level</span><span>Source</span><span>Message</span></div>
    <div class="rows" id="history" style="flex:1"></div>
  </section>
</div>`;

export default {
  title: "Faults",
  mount(root) {
    root.innerHTML = TEMPLATE;
    const $ = (id) => root.querySelector("#" + id);
    const offs = [];

    function renderActive() {
      const rows = [...active.values()].sort((a, b) => (a.tone === "bad" ? 0 : 1) - (b.tone === "bad" ? 0 : 1) || (b.since ?? 0) - (a.since ?? 0));
      $("active").innerHTML = rows.length ? rows.map((f) =>
        `<div class="fr ${f.tone === "bad" ? "crit" : "warnrow"}"><span class="lv ${f.tone}">${f.level}</span>` +
        `<span class="mono">${clock(f.since)}</span><span class="mono" title="${escapeHtml(f.source)}">${escapeHtml(f.source)}</span>` +
        `<span class="what" title="${escapeHtml(f.what)}">${escapeHtml(f.what)}</span>` +
        `<span class="mono" title="${escapeHtml(f.value)}">${escapeHtml(f.value)}</span><span class="mono mute">${escapeHtml(f.limit)}</span></div>`).join("")
        : `<div class="empty">${cavs.status === "open" ? "No active faults in the recorded data." : "Not connected to the bag bridge."}</div>`;
      $("limits").textContent = `Limits from Settings: no message over ${getSetting("faultNoMessageMs")} ms is CRITICAL · ` +
        `timestamp delay over ${getSetting("faultDelayMs")} ms is a WARNING · message rate under ${getSetting("faultRatePct")} % of expected is a WARNING · ` +
        `safety filter holding: ${getSetting("faultSafetyFalse") ? "shown" : "hidden"}. ` +
        `Message rates are measured by the bridge (calculated, not recorded); a camera is only measured while it is selected.`;
    }

    function renderHistory() {
      const rows = [...history, ...rosoutRows()]
        .filter((r) => clearedAfter == null || (r.stamp ?? 0) > clearedAfter)
        .sort((a, b) => (b.stamp ?? 0) - (a.stamp ?? 0)).slice(0, 300);
      $("history").innerHTML = rows.length ? rows.map((r) =>
        `<div class="hr"><span class="mono">${clock(r.stamp)}</span><span class="lv ${r.tone}">${escapeHtml(r.label)}</span>` +
        `<span class="mono mute" title="${escapeHtml(r.source)}">${escapeHtml(r.source)}</span>` +
        `<span title="${escapeHtml(r.msg)}">${escapeHtml(r.msg)}</span></div>`).join("")
        : `<div class="empty">No faults or warnings since cleared.</div>`;
    }

    const render = () => { renderActive(); renderHistory(); };
    listeners.add(render);
    offs.push(() => listeners.delete(render));
    offs.push(cavs.onStatus(renderActive));

    // Clear: two steps, so one tap can't wipe the history (Hudson's feedback on deleting logs).
    let confirmTimer = null;
    const btn = $("clear");
    const reset = () => { clearTimeout(confirmTimer); btn.textContent = "Clear"; btn.classList.remove("confirm"); };
    btn.onclick = () => {
      if (!btn.classList.contains("confirm")) {
        btn.textContent = "Tap again to clear"; btn.classList.add("confirm");
        confirmTimer = setTimeout(reset, 4000);
        return;
      }
      clearedAfter = state.bagTime; reset(); renderHistory();
    };
    offs.push(reset);

    evaluate(); render();
    return () => offs.forEach((off) => off());
  },
};
