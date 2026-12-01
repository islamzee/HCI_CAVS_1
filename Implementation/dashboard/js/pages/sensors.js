// Sensors page (Figma "Sensors" / "occ_sensors"). Owner: Caleb.
// Answers "is the sensor data coming in, and what did the sensors report?" with recorded values only (C-021).
// Left: camera (default CAM 1, Default camera setting) or the LiDAR occupancy grid (C-016), switched with buttons.
// Right (Checkpoint 2 sketch): Topic Rates table (expected rate, measured rate, last message, stamp delay per topic,
// amber/red by the fault thresholds in Settings), then the data ages and LiDAR telemetry the safety filter records.
// Measured rate, last message and stamp delay come from the bridge's topic_rates message (cavs.onTopicRates; measured
// in bag time, not recorded). See "Topic rates" in Frontend_Data_Guide_v2.md.

import { cameraSrc, yawFromQuaternion } from "../../../client/cavs-client.js";
import { num, ms, escapeHtml } from "../lib/format.js";

/** Recorded seconds shown in ms under 1 s, otherwise in s (unit change only). */
const secs = (v) => (v != null && v >= 1 ? num(v, 2, "s") : ms(v));
import { getSetting, onSettingChange, gridFactor } from "../settings.js";
import { COLORS, gridCanvas, occupancyRGB, fitCanvas, scaleBar, redrawer, distanceRings } from "../lib/draw.js";

// ---------------------------------------------------------------- vehicle marker (same as js/pages/home.js)
// Copied from home.js so both occupancy grids look the same. If these move to lib/draw.js, import them instead.
const VEHICLE_MARKER_PX = [24, 15];
function markerPath(L, B) {
  return [[0, -L / 2], [B / 2, -L / 6], [B / 2, L / 2], [-B / 2, L / 2], [-B / 2, -L / 6]];
}
function drawVehicle(ctx, x, y) {
  const [L, B] = VEHICLE_MARKER_PX;
  ctx.save(); ctx.translate(x, y);
  ctx.beginPath();
  markerPath(L, B).forEach(([px, py], i) => (i ? ctx.lineTo(px, py) : ctx.moveTo(px, py)));
  ctx.closePath();
  ctx.fillStyle = COLORS.acc; ctx.strokeStyle = "#fff"; ctx.lineWidth = 1.5; ctx.lineJoin = "round";
  ctx.fill(); ctx.stroke();
  ctx.restore();
}
function vehicleIcon(heightPx) {
  const [L, B] = VEHICLE_MARKER_PX, w = (heightPx * B / L).toFixed(1);
  const pts = markerPath(L, B).map((p) => p.join(",")).join(" ");
  return `<svg width="${w}" height="${heightPx}" viewBox="${-B / 2} ${-L / 2} ${B} ${L}" aria-hidden="true" ` +
    `style="vertical-align:middle;margin-right:7px"><polygon points="${pts}" fill="${COLORS.acc}"/></svg>`;
}
/** Vehicle centre, heading and size from the recorded footprint (same method as home.js). */
function vehiclePose(fp, odom) {
  if (!fp || fp.length < 3) return null;
  const cx = fp.reduce((s, p) => s + p[0], 0) / fp.length, cy = fp.reduce((s, p) => s + p[1], 0) / fp.length;
  let best = 0, yaw = 0;
  fp.forEach((p, i) => {
    const q = fp[(i + 1) % fp.length], len = Math.hypot(q[0] - p[0], q[1] - p[1]);
    if (len > best) { best = len; yaw = Math.atan2(q[1] - p[1], q[0] - p[0]); }
  });
  if (odom && Math.cos(yaw - yawFromQuaternion(odom.qz, odom.qw)) < 0) yaw += Math.PI;
  let fMin = Infinity, fMax = -Infinity, lMin = Infinity, lMax = -Infinity;
  for (const [x, y] of fp) {
    const dx = x - cx, dy = y - cy, f = dx * Math.cos(yaw) + dy * Math.sin(yaw), l = -dx * Math.sin(yaw) + dy * Math.cos(yaw);
    fMin = Math.min(fMin, f); fMax = Math.max(fMax, f); lMin = Math.min(lMin, l); lMax = Math.max(lMax, l);
  }
  return { cx, cy, yaw, length: fMax - fMin, width: lMax - lMin };
}

// ---------------------------------------------------------------- recorded value wording
const THERMAL = { 0: "Normal", 1: "Shutdown imminent" };
const shotText = (v) => (v === 0 ? "Normal" : v === 1 ? "Limiting imminent" : `Reduction step ${v}`);

const CSS = `
.sensors { flex: 1; min-height: 0; display: grid; grid-template-columns: minmax(0, 1fr) clamp(440px, 34%, 560px); gap: 14px; }
.sensors .side { display: flex; flex-direction: column; gap: 14px; min-height: 0; overflow-y: auto; }
.sensors .side .panel { flex: none; }
.sensors .kv { padding: 8px 4px; }
.sensors .kv b.warn, .sensors .kv b.bad { font-weight: 700; }
.sensors .rates { flex: none; }
.sensors .tr { display: grid; grid-template-columns: minmax(0, 1fr) 70px 66px 62px 54px; gap: 6px; align-items: center; font-size: 12.5px;
               padding: 8px 6px; border-bottom: 1.5px solid var(--rule); border-left: 4px solid transparent; }
.sensors .tr.head { font-size: 11.5px; font-weight: 700; color: var(--mute); text-transform: uppercase; letter-spacing: .03em; padding-top: 2px; }
.sensors .tr > span { overflow: hidden; text-overflow: ellipsis; white-space: nowrap; }
.sensors .tr > span:first-child { white-space: normal; overflow-wrap: anywhere; }
.sensors .tr.crit { background: var(--bad-bg); border-left-color: var(--bad); }
.sensors .tr.warnrow { background: var(--warn-bg); border-left-color: var(--warn); }
.sensors .legend { font-size: 12px; color: var(--mute); margin: 8px 4px 0; display: flex; flex-direction: column; align-items: flex-start; gap: 4px; }
.sensors .src { font: 500 12px var(--mono); color: var(--mute); margin: 8px 4px 0; overflow-wrap: anywhere; }
.sensors .gridwrap { flex: 1; min-height: 0; display: flex; gap: 18px; align-items: stretch; }
.sensors .gridwrap[hidden], .sensors .camimg[hidden] { display: none; }
.sensors .gridbox { position: relative; flex: 1; min-width: 0; }
.sensors .gridbox canvas { position: absolute; inset: 0; width: 100%; height: 100%; border: 1.5px solid var(--rule); }
`;

const TEMPLATE = `
<style>${CSS}</style>
<div class="sensors">
  <section class="panel">
    <h3><span id="viewTitle">▣ CAMERA</span><span class="actions" id="viewBtns">
      <button class="btn" data-view="0">CAM 0</button><button class="btn" data-view="1">CAM 1</button><button class="btn" data-view="2">CAM 2</button><button class="btn" data-view="grid">OCC GRID</button></span></h3>
    <div class="camimg" id="camBox">
      <div class="noimg" id="camX">
        <svg viewBox="0 0 24 24" aria-hidden="true"><rect x="3" y="4" width="18" height="16" rx="2"/><circle cx="8.5" cy="9.5" r="1.8"/><path d="M3 17l5-5 4 4 3-3 6 6"/><path d="M2 2l20 20"/></svg>
        <span id="camXmsg">No image available</span>
      </div>
      <img id="camImg" alt="" hidden>
      <span class="tag l" id="camL"></span><span class="tag r" id="camR">no image</span>
    </div>
    <div class="gridwrap" id="gridBox" hidden>
      <div class="gridbox"><canvas id="grid"></canvas></div>
      <div class="lleg">
        <div><i style="background:${COLORS.bad}"></i>Occupied</div>
        <div><i style="background:#fafaf8;border:1px solid ${COLORS.line}"></i>Free</div>
        <div><i style="background:rgb(${COLORS.unknown});border:1px solid ${COLORS.line}"></i>Unknown</div>
        <div>${vehicleIcon(15)}Vehicle<div class="mute" style="font-size:12px;padding-left:16px">not to scale</div></div>
        <div class="meta" id="gridMeta">waiting for<br>/local_costmap/<wbr>voxel_layer</div>
      </div>
    </div>
  </section>

  <div class="side">
    <section class="panel rates"><h3><span>TOPIC RATES</span></h3>
      <div class="tr head"><span>Topic</span><span>Expected</span><span>Measured</span><span>Last msg</span><span>Delay</span></div>
      <div id="rates"></div>
      <div class="legend"><span><b class="warn">●</b> Amber: under <span id="lgPct"></span> % of expected or stamp delay over <span id="lgDelay"></span> ms</span><span><b class="bad">●</b> Red: no message for <span id="lgNone"></span> ms (or 3 missed messages, if longer)</span></div>
      <div class="src" id="ratesNote"></div>
    </section>

    <section class="panel"><h3><span>SENSOR HEALTH</span></h3>
      <div class="kv"><span>Safety filter</span><b id="sOk">—</b></div>
      <div class="kv"><span>LiDAR age</span><b class="mono" id="aLidar">—</b></div>
      <div class="kv"><span>Odometry age</span><b class="mono" id="aOdom">—</b></div>
      <div class="kv"><span>Command age</span><b class="mono" id="aCmd">—</b></div>
      <div class="kv"><span>TF age</span><b class="mono" id="aTf">—</b></div>
      <div class="kv"><span>Timestamp delay</span><b class="mono" id="aOffset">—</b></div>
      <div class="kv"><span>LiDAR thermal</span><b id="oThermal">—</b></div>
      <div class="kv"><span>LiDAR shot limiting</span><b id="oShot">—</b></div>
      <div class="src">/mtx/velocity_filter/status · /ouster/telemetry</div>
    </section>
  </div>
</div>`;

export default {
  title: "Sensors",
  mount(root, { cavs }) {
    root.innerHTML = TEMPLATE;
    const $ = (id) => root.querySelector("#" + id);
    const offs = [];
    const on = (topic, fn) => offs.push(cavs.on(topic, fn));
    const set = (id, text, cls) => { const el = $(id); el.textContent = text; if (cls !== undefined) el.className = cls; };

    // ------------------------------------------------------------ view buttons: CAM 0/1/2 or occupancy grid
    let view = "cam", camId = getSetting("defaultCamera"), camHz = 2, camTimer = null;
    function showView() {
      $("camBox").hidden = view !== "cam";
      $("gridBox").hidden = view !== "grid";
      $("viewTitle").textContent = view === "grid" ? "◎ LiDAR · OCCUPANCY GRID" : "▣ CAMERA";
      root.querySelectorAll("#viewBtns .btn").forEach((b) =>
        b.classList.toggle("on", view === "grid" ? b.dataset.view === "grid" : b.dataset.view === String(camId)));
      if (view === "grid") drawGrid();
    }
    root.querySelectorAll("#viewBtns .btn").forEach((b) => (b.onclick = () => {
      if (b.dataset.view === "grid") view = "grid";
      else { view = "cam"; cavs.setCamera(+b.dataset.view); }   // the bridge answers with a settings message
      showView();
    }));

    // ------------------------------------------------------------ camera (the bridge only sends the selected camera)
    function noImage(msg) {
      $("camImg").hidden = true; $("camX").style.display = "";
      set("camXmsg", msg); set("camR", "no image");
    }
    function armStale() {
      clearTimeout(camTimer);
      camTimer = setTimeout(() => noImage(`No image from CAM ${camId}`), Math.max(3000, 3000 / camHz));
    }
    offs.push(() => clearTimeout(camTimer));
    offs.push(cavs.onSettings((s) => {
      if (s.camera_hz) camHz = s.camera_hz;
      if (s.camera != null && s.camera !== camId) { camId = s.camera; noImage(`Waiting for CAM ${camId}`); armStale(); }
      set("camL", `CAM ${camId} · /cam_${camId}/image_raw`);
      showView();
    }));
    for (const c of [0, 1, 2]) {
      on(`/cam_${c}/image_raw`, (d) => {
        if (c !== camId) return;
        const img = $("camImg");
        img.src = cameraSrc(d); img.hidden = false; $("camX").style.display = "none"; armStale();
        set("camR", `${d.width} × ${d.height} · ${d.encoding}`);
      });
    }

    // ------------------------------------------------------------ topic rates (Checkpoint 2 sketch, right side)
    // Expected rates are the recorded rates from the sketch. Measured rate, last message and stamp delay are measured by
    // the bridge (topic_rates, once a second). An entry is null until the topic's first message; cameras nobody is
    // viewing are null and listed in not_subscribed, shown as "not viewed" (not red).
    const TOPIC_ROWS = [["/cam_0/image_raw", 19], ["/cam_1/image_raw", 19], ["/cam_2/image_raw", 19], ["/ouster/points", 10],
      ["/ouster/imu", 100], ["/dlio/odom_node/odom", 100], ["/mtx/odom", 100], ["/local_costmap/costmap", 2],
      ["/mtx/velocity_filter/status", 20], ["/diagnostics", 2]];
    const topicStats = (t) => { const r = cavs.topicRates?.rates[t]; return r && { hz: r.hz, lastMsgS: r.last_msg_s, delayS: r.stamp_delay_s }; };
    const notViewed = (t) => !!cavs.topicRates?.not_subscribed?.includes(t);
    function renderRates() {
      const noMsg = getSetting("faultNoMessageMs"), delay = getSetting("faultDelayMs"), pct = getSetting("faultRatePct");
      set("lgPct", String(pct)); set("lgDelay", String(delay)); set("lgNone", String(noMsg));
      set("ratesNote", cavs.topicRates
        ? `Measured by the bridge over the last ${cavs.topicRates.window_s} s of bag time (calculated, not recorded). A camera is measured while it is selected.`
        : "Waiting for the bridge's topic rates.");
      $("rates").innerHTML = TOPIC_ROWS.map(([topic, exp]) => {
        const st = topicStats(topic), nv = !st && notViewed(topic);
        const redMs = Math.max(noMsg, 3000 / exp);
	const crit = !!st && st.lastMsgS * 1000 > redMs;
        const lowRate = !!st && st.hz < exp * pct / 100, slow = !!st && st.delayS != null && st.delayS * 1000 > delay;
        const cell = (v, text, tone) => `<span class="mono ${tone}">${v == null ? "—" : text}</span>`;
        const head = `<span class="mono" title="${escapeHtml(topic)}">${escapeHtml(topic)}</span><span class="mono mute">${exp} Hz</span>`;
        const body = nv ? `<span class="mono mute" style="grid-column: span 3" title="Select this camera to measure it">not viewed</span>`
          : cell(st?.hz, num(st?.hz, 2, "Hz"), crit ? "bad" : lowRate ? "warn" : "") +
            cell(st?.lastMsgS, secs(st?.lastMsgS), crit ? "bad" : "") + cell(st?.delayS, secs(st?.delayS), slow ? "warn" : "");
        return `<div class="tr ${crit ? "crit" : lowRate || slow ? "warnrow" : ""}">${head}${body}</div>`;
      }).join("");
    }
    offs.push(cavs.onTopicRates(renderRates));
    offs.push(onSettingChange((key) => key.startsWith("fault") && renderRates()));

    // ------------------------------------------------------------ sensor health (recorded values, coloured by Settings thresholds)
    function age(id, seconds) {
      if (seconds == null) return set(id, "—", "mono");
      if (seconds < 0) return set(id, "not received", "mono mute");       // recorded as negative = not received yet
      set(id, secs(seconds), "mono" + (seconds * 1000 > getSetting("faultNoMessageMs") ? " bad" : ""));
    }
    function renderHealth() {
      const d = cavs.latest("/mtx/velocity_filter/status");
      if (d) {
        $("sOk").innerHTML = `<span class="dot ${d.ok ? "ok" : "warn"}"></span>` +
          escapeHtml(d.ok ? "ok" : "holding: " + (d.inhibit_reasons.join(", ") || "—"));
        age("aLidar", d.lidar_age_s); age("aOdom", d.odom_age_s); age("aCmd", d.cmd_age_s); age("aTf", d.tf_age_s);
        const off = d.clock_offset_s;
        set("aOffset", secs(off), "mono" + (off != null && off * 1000 > getSetting("faultDelayMs") ? " warn" : ""));
      }
      const t = cavs.latest("/ouster/telemetry");
      if (t) {
        const th = t.thermal_shutdown, sh = t.shot_limiting;
        $("oThermal").innerHTML = `<span class="dot ${th ? "bad" : "ok"}"></span>` + escapeHtml(THERMAL[th] ?? String(th));
        $("oThermal").title = `thermal_shutdown=${th} · countdown_thermal_shutdown=${t.countdown_thermal_shutdown}`;
        $("oShot").innerHTML = `<span class="dot ${sh ? "warn" : "ok"}"></span>` + escapeHtml(shotText(sh));
        $("oShot").title = `shot_limiting=${sh} · countdown_shot_limiting=${t.countdown_shot_limiting}`;
      }
    }
    on("/mtx/velocity_filter/status", renderHealth);
    on("/ouster/telemetry", renderHealth);
    offs.push(onSettingChange((key) => key.startsWith("fault") && renderHealth()));

    // ------------------------------------------------------------ LiDAR occupancy grid (same view as Home)
    // Vehicle at the centre, front up. The "Occupancy grid view" setting sets the metres shown around the vehicle.
    let voxel = null;
    const drawGrid = redrawer(() => {
      const cv = $("grid"); if (!cv || !voxel || view !== "grid") return;
      const { ctx, w, h } = fitCanvas(cv);
      if (!w || !h) return;
      const g = voxel.grid, res = g.resolution, W = g.width * res, H = g.height * res;
      const fp = cavs.latest("/local_costmap/published_footprint")?.points;
      const pose = vehiclePose(fp, cavs.latest("/mtx/odom"));
      const { cx, cy, yaw } = pose || { cx: g.origin_x + W / 2, cy: g.origin_y + H / 2, yaw: Math.PI / 2 };
      const margin = getSetting("gridMarginM");
      const span = pose ? Math.max(pose.length, pose.width) + 2 * margin : Math.max(W, H);
      const k = Math.min(w, h) / span;                                     // pixels per metre
      ctx.fillStyle = `rgb(${COLORS.unknown})`; ctx.fillRect(0, 0, w, h);
      const sn = Math.sin(yaw), cs = Math.cos(yaw);
      const a = k * sn, b = -k * cs, c = -k * cs, d = -k * sn;
      ctx.save();
      ctx.transform(a, b, c, d, w / 2 - a * cx - c * cy, h / 2 - b * cx - d * cy);
      ctx.translate(g.origin_x, g.origin_y + H); ctx.scale(res, -res);
      ctx.imageSmoothingEnabled = false;
      ctx.drawImage(voxel.canvas, 0, 0);
      ctx.restore();
      const boldM = pose ? margin : ([1, 5, 10, 20].find((m) => m * k >= 20) || 50);
      const thin = res * k >= 4, step = thin ? res * k : boldM * k;
      const perBold = Math.max(1, Math.round(boldM / (thin ? res : boldM))), n = Math.ceil(Math.max(w, h) / 2 / step) + 1;
      for (let i = -n; i <= n; i++) {
        const bold = i % perBold === 0;
        ctx.strokeStyle = bold ? "#9aa1a9" : "#e3e6e9"; ctx.lineWidth = bold ? 1.2 : 0.6;
        const x = w / 2 + i * step, y = h / 2 + i * step;
        ctx.beginPath(); ctx.moveTo(x, 0); ctx.lineTo(x, h); ctx.moveTo(0, y); ctx.lineTo(w, y); ctx.stroke();
      }
      if (pose) distanceRings(ctx, { k }, w / 2, h / 2, w, h, 10, 14);
      if (pose) drawVehicle(ctx, w / 2, h / 2);
      scaleBar(ctx, { k }, h, boldM);
      $("gridMeta").innerHTML = `/local_costmap/<wbr>voxel_layer<br>${g.width} × ${g.height} cells<br>${num(res, 2, "m")} per cell`;
    });
    // drawn cell size follows the "Occupancy grid resolution" setting, same as Home (settings.js gridFactor)
    let voxelMsg = null;
    const decodeVoxel = async () => { const d = voxelMsg; if (!d) return; const v = await gridCanvas(d, occupancyRGB, gridFactor(d.resolution)); if (d === voxelMsg) { voxel = v; drawGrid(); } };
    on("/local_costmap/voxel_layer", (d) => { voxelMsg = d; decodeVoxel(); });
    on("/local_costmap/published_footprint", drawGrid);
    on("/mtx/odom", drawGrid);
    offs.push(onSettingChange((key) => { if (key === "gridMarginM") drawGrid(); if (key === "gridCellM") decodeVoxel(); }));

    offs.push(cavs.onRestart(() => { voxel = null; voxelMsg = null; }));
    const ro = new ResizeObserver(() => drawGrid());
    ro.observe(root);
    offs.push(() => ro.disconnect());

    set("camL", `CAM ${camId} · /cam_${camId}/image_raw`);
    renderRates(); renderHealth(); showView();
    return () => offs.forEach((off) => off());
  },
};