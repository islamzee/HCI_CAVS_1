// Topic rate check, one rule for the Sensors table, the Faults page and the header alert.
// Measured rate, last message and stamp delay come from the bridge's topic_rates message (once a second, bag time,
// calculated by the bridge, not recorded). See "Topic rates" in Frontend_Data_Guide_v2.md.
// Thresholds are the Fault settings: red = no message for faultNoMessageMs (or 3 missed messages, if longer),
// amber = rate under faultRatePct % of expected, or stamp delay over faultDelayMs.

import { cavs, state } from "../state.js";
import { getSetting } from "../settings.js";

/** [topic, expected Hz]. Expected rates are the recorded rates from the Checkpoint 2 sketch. */
export const TOPIC_ROWS = [["/cam_0/image_raw", 19], ["/cam_1/image_raw", 19], ["/cam_2/image_raw", 19], ["/ouster/points", 10],
  ["/ouster/imu", 100], ["/dlio/odom_node/odom", 100], ["/mtx/odom", 100], ["/local_costmap/costmap", 2],
  ["/mtx/velocity_filter/status", 20], ["/diagnostics", 2]];

// An entry is null until the topic's first message. To tell "not started yet" from "never sent", a null entry only
// counts as no message once rates have been coming in for longer than the red limit (in bag time).
let ratesSince = null;   // bag time of the first topic_rates message since connect / restart
cavs.onTopicRates(() => { if (ratesSince == null) ratesSince = state.bagTime; });
cavs.onRestart(() => { ratesSince = null; });

/** Red limit in ms for a topic: the "No messages" setting, or 3 missed messages if that is longer. */
export const redLimitMs = (expHz) => Math.max(getSetting("faultNoMessageMs"), 3000 / expHz);

/**
 * Check one topic against the Fault settings.
 * st: { hz, lastMsgS, delayS } or null · notViewed: camera nobody is viewing (not measured, not a fault)
 * neverArrived: no message since rates started · crit: red · lowRate, slow: amber.
 */
export function rateCheck(topic, expHz) {
  const r = cavs.topicRates, raw = r?.rates?.[topic];
  const st = raw ? { hz: raw.hz, lastMsgS: raw.last_msg_s, delayS: raw.stamp_delay_s } : null;
  const notViewed = !st && !!r?.not_subscribed?.includes(topic);
  const redMs = redLimitMs(expHz);
  const waitedMs = ratesSince != null && state.bagTime != null ? (state.bagTime - ratesSince) * 1000 : 0;
  const neverArrived = !!r && !st && !notViewed && waitedMs > redMs;
  const crit = neverArrived || (!!st && st.lastMsgS * 1000 > redMs);
  const lowRate = !!st && st.hz < expHz * getSetting("faultRatePct") / 100;
  const slow = !!st && st.delayS != null && st.delayS * 1000 > getSetting("faultDelayMs");
  return { st, notViewed, neverArrived, crit, lowRate, slow, redMs };
}
