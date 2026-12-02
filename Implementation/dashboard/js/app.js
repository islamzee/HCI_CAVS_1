// App shell: header, bottom nav, page router, alert summary. Author: Zeenat Islam
//
// Each page is a module in js/pages/ exporting  { title, mount(root, ctx) }  where mount returns a cleanup
// function. ctx = { cavs, state }. See dashboard/README.md.

import { cavs, state, estopLatched } from "./state.js";
import { clock, dateLabel } from "./lib/format.js";
import home from "./pages/home.js";
import map from "./pages/map.js";
import sensors from "./pages/sensors.js";
import logs from "./pages/logs.js";
import faults, { getActiveFaults, onFaultsChange } from "./pages/faults.js";
import settings from "./pages/settings.js";
import { mountEstop } from "./estop.js";
import { getSetting, onSettingChange } from "./settings.js";

const PAGES = { home, map, sensors, logs, faults, settings };
const $ = (id) => document.getElementById(id);

// ---------------------------------------------------------------- router
let cleanup = null;
function route() {
  const name = (location.hash.match(/^#\/(\w+)/) || [])[1] || "home";
  const page = PAGES[name] || home;
  if (cleanup) { try { cleanup(); } catch (e) { console.error(e); } }
  const root = $("page");
  root.replaceChildren();
  cleanup = page.mount(root, { cavs, state }) || null;
  document.querySelectorAll(".bottom a").forEach((a) => a.classList.toggle("on", a.dataset.page === name));
  document.title = `${page.title} · Autonomous Vehicle Testing`;
}
window.addEventListener("hashchange", route);
route();

// ---------------------------------------------------------------- header
function setStatus(el, text, tone) {
  el.textContent = text;
  el.className = tone;
}

mountEstop($("estopBtn"));   // shown, but not connected to the vehicle (see js/estop.js)

// Default camera and camera frame rate (Settings): the bridge starts every connection on CAM 2 at 2 FPS, so ask
// for the chosen ones on each (re)connect, and apply them at once when a setting changes.
cavs.onStatus((s) => {
  if (s !== "open") return;
  cavs.setCamera(getSetting("defaultCamera"));
  cavs.setCameraRate(getSetting("cameraHz"));
});
onSettingChange((key, value) => {
  if (key === "defaultCamera") cavs.setCamera(value);
  if (key === "cameraHz") cavs.setCameraRate(value);
});

cavs.onStatus((s) => {
  const el = $("conn");
  el.textContent = s === "open" ? "● LIVE" : s === "connecting" ? "● CONNECTING" : "○ NOT CONNECTED";
  el.className = "conn" + (s === "open" ? " live" : "");
});
cavs.onSettings(() => {
  $("bagName").textContent = state.bag ? `bag playback · ${state.bag.name}` : "bag playback";
});

cavs.on("/mtx/velocity_filter/status", (d) => setStatus($("hSafety"), d.ok ? "OK" : "INHIBIT", d.ok ? "ok" : "warn"));

function headerTick() {
  const nav2 = Object.values(state.diagnostics).find((s) => s.name.includes("Nav2"));
  if (nav2) setStatus($("hNav2"), nav2.level === 0 ? "Active" : ["OK", "WARN", "ERROR", "STALE"][nav2.level] || "?", nav2.level === 0 ? "ok" : nav2.level === 1 ? "warn" : "bad");
  const bridge = state.diagnostics["mtx_nav2/drive_bridge"];
  if (bridge) setStatus($("hBridge"), bridge.message.split(" ")[0] || "—", bridge.level === 0 ? "ok" : bridge.level === 1 ? "warn" : "bad");
  const estop = estopLatched();
  if (estop != null) setStatus($("hEstop"), estop ? "Latched" : "Clear", estop ? "bad" : "ok");
  $("clock").textContent = clock(state.bagTime);
  $("date").textContent = dateLabel(state.bagTime);
  updateAlert();
}
setInterval(headerTick, 250);
onFaultsChange(updateAlert);

// ---------------------------------------------------------------- alert summary (recorded flags only)
function updateAlert() {
  const el = $("alert");
  const show = (text, tone, all = text, link = false) => {
    el.textContent = text; el.className = "alert " + tone + (link ? " link" : ""); el.title = all;
    if (link) { el.setAttribute("role", "link"); el.tabIndex = 0; } else { el.removeAttribute("role"); el.removeAttribute("tabindex"); }
  };
  if (cavs.status !== "open") return show("○ Not connected to the bag bridge", "");
  // active alerts, worst first; worded for the operator
  // same list as the Faults page (e-stop, safety filter, diagnostics, data ages, timestamp delay, collision monitor, LiDAR,
  // and topic rates, which the bridge measures rather than the bag recording them)
  const alerts = getActiveFaults().map((f) => ({ text: f.alert ?? f.what, tone: f.tone }));
  if (!alerts.length) return show("◇ No Active Alerts", "");
  const more = alerts.length > 1 ? `  (+${alerts.length - 1} more)` : "";
  show(`⚠ ${alerts[0].text}${more}`, alerts[0].tone,
    alerts.map((a) => a.text).join("\n") + "\n\nClick to open Faults", true);   // hover: every active alert
}

// clicking the alert (when there is one) opens the Faults page
const openFaults = () => { if ($("alert").classList.contains("link")) location.hash = "#/faults"; };
$("alert").addEventListener("click", openFaults);
$("alert").addEventListener("keydown", (e) => { if (e.key === "Enter" || e.key === " ") { e.preventDefault(); openFaults(); } });
