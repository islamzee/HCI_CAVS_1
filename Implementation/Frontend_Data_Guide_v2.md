# Front-end data guide: getting live data for your module

For: everyone building a dashboard module (Home, Map, Sensors, Faults, Logs, Settings).
Author: Zeenat Islam · v2 · 1 Dec 2026 (v1, 9 Nov 2026, described the old `autonomy_demo_0` bag: see `_Archive/`)

You do not need ROS. A Podman pod on your laptop replays the recorded run (HCI-bag-v2, `hopefully_fixed_0`,
85 s, looping) and streams its data as JSON over a websocket. Your page connects to it like any other websocket.

```
 your laptop
 ┌──────────────── Podman pod ────────────────┐
 │ bag player ──► bridge  ws://localhost:8765/ │──► your front end (any framework, any port)
 └─────────────────────────────────────────────┘
```

---

## 1. Start the data (every work session)

One-time setup is in [README.md](README.md#windows-setup) (install Podman Desktop; a slim bag comes with the repo).

| | Windows | macOS |
|---|---|---|
| Start | double-click `Implementation\start-windows.bat` | `cd Implementation && ./pod.sh up` |
| Stop | double-click `Implementation\stop-windows.bat` | `./pod.sh down` |

Which bag plays: the full `Dataset/HCI-bag-v2` if you downloaded it ([how](../Dataset/HCI-bag-v2/README.md)),
otherwise `Dataset/HCI-bag-v2_slim` from the repo. The slim copy has every dashboard topic and message, except:
camera images are thinned to one frame every 2 s per camera, and there are no LiDAR point clouds. So on the
slim bag, camera views update slowly and the camera and `/ouster/points` rows of the topic rates are off.

Check it works: open **http://localhost:8765/**. This probe page lists every topic with its latest values.
If you see numbers changing, your front end can connect.

The run loops: every 85 s the data jumps back to the start (see section 5).

---

## 2. Connect from your front end

**Building a page of the shared dashboard?** Use [dashboard/README.md](dashboard/README.md) instead. The app already connects; your page receives `cavs` in `mount()`. The rest of this section is for code outside the dashboard.


Use the helper [client/cavs-client.js](client/cavs-client.js). It's one file with no dependencies: copy it into your project.

```js
import { CavsClient, decodeGrid, cameraSrc, yawFromQuaternion } from "./cavs-client.js";

const cavs = new CavsClient("ws://localhost:8765/");   // create ONE per app and share it

cavs.onStatus((s) => console.log("bridge:", s));        // "connecting" | "open" | "closed" (reconnects by itself)
cavs.on("/mtx/odom", (d) => {
  vehicle.x = d.x; vehicle.y = d.y;                     // metres, frame "odom"
  vehicle.speed = d.linear_x;                           // m/s, as recorded
});
cavs.onRestart(() => clearMyTables());                  // the bag started again from 00:00
```

- `cavs.on(topic, fn)` returns an unsubscribe function. In React, call it inside `useEffect` and return it as the cleanup.
- `cavs.on("*", (data, topic) => ...)` receives every topic.
- `cavs.latest(topic)` returns the newest value received on a topic.

Working example: [client/example.html](client/example.html). To try it, run `python -m http.server 8000` inside `Implementation/client`,
then open `http://localhost:8000/example.html`. ES modules don't load from `file://`.

Your dev server (Vite, React, plain HTML) can use any port; the bridge accepts connections from any origin.

**Not using the helper?** Every websocket message is one JSON object:
```
{"type":"msg", "topic":"/mtx/odom", "data":{...}}                  data for a topic
{"type":"hello", "camera":2, "camera_hz":2.0, ...}                 first message after connecting
{"type":"history_end", "messages":205}                             see "When you connect" below
{"type":"playback", "event":"restart"}                             bag looped back to 00:00
{"type":"settings", "camera":0, "camera_hz":5.0}                   reply to a command
{"type":"topic_rates", "rates":{...}, "not_subscribed":[...]}      once a second, see "Topic rates" in section 4
```
Commands you can send: `{"cmd":"camera","id":0|1|2}` and `{"cmd":"camera_rate","hz":0.2..10}`.

**When you connect**, the bridge first sends the latest message of each event topic (e-stop, arbiter, plan,
diagnostics, collision monitor) and the last 200 `/rosout` lines, then `history_end`. After that, everything is live.
So a page opened mid-run still shows the correct e-stop state and recent log lines.

---

## 3. Which topics your module needs

From `Sketches/Finalized-list-of-sketches.txt`. Full field list in section 4.

| Module | Owner | Topics |
|---|---|---|
| **Map** (waypoints, path, obstacles) | Nathan | `/mtx/odom` (vehicle position + heading), `/plan` (planned path), `/dlio/odom_node/path` (driven path), `/local_costmap/published_footprint` (vehicle outline), `/global_costmap/costmap` and `/local_costmap/costmap` (obstacles), `/mtx/nav/stop_zone`, `/mtx/nav/slowdown_zone`, `/mtx/nav/collision_monitor_state` |
| **Logs, Status** | Chuck | `/rosout` (log lines), `/mtx/arbiter_status` (mode), `/diagnostics` (Nav2 + drive bridge), `/mtx/estop`, `/mtx/velocity_filter/status` (safety filter) |
| **Sensors, Faults** | Caleb | `/cam_0/1/2/image_raw` + `/cam_N/meta`, `/local_costmap/voxel_layer` (occupancy grid view), `/ouster/telemetry`, `/mtx/velocity_filter/status` (`*_age_s` fields), `/mtx/nav/collision_monitor_state`, `/rosout` (level ≥ 30) |
| **Home / Dashboard** | Zeenat | header: `/mtx/velocity_filter/status`, `/diagnostics`, `/mtx/estop`; drive status: `/mtx/arbiter_status`, `/mtx/odom`, `/mtx/cmd_vel_autonomy`, `/mtx/drive_command`; plus camera, grid, map and log as above |

---

## 4. Field reference

Values are exactly as recorded in the bag: no field is calculated by the bridge.
`stamp` = recorded time in seconds since 1970 (UTC). The run is 16 Nov 2026, 16:19:30–16:20:55 CST, so show it in `America/Chicago`.
Rates in brackets are the recorded rates in HCI-bag-v2.
"Sent" = the maximum rate the bridge sends to your browser. Topics marked *every message* are never dropped.

### Vehicle state and safety
| Topic | Sent | Fields |
|---|---|---|
| `/mtx/arbiter_status` | every message (5 Hz) | `mode` (0 MANUAL, 1 AUTONOMY, 2 ESTOP), `autonomy_requested`, `autonomy_active`, `estop`, `joy_fresh`, `autonomy_cmd_fresh`, `active_source` (`"autonomy"`, `"manual"`, `"stop"`, `""`), `inhibit_reasons` (list of strings). This run: MANUAL most of the time, AUTONOMY for about 18 s. |
| `/mtx/velocity_filter/status` | 5 Hz (20 Hz), plus at once whenever `ok`/`inhibit_reasons` changes | `ok`, `inhibit_reasons`, `cmd_age_s`, `odom_age_s`, `tf_age_s`, `lidar_age_s`, `clock_offset_s` (seconds). This run: `ok` false with `no_cmd` for about a third of the run. |
| `/mtx/estop` | every message | `data` (true = software e-stop latched). **Not in this run** (0 messages): use `estop` in `/mtx/arbiter_status`. |
| `/mtx/nav/collision_monitor_state` | every message | `action_type` (0 none, 1 stop, 2 slowdown, 3 approach, 4 limit), `polygon_name`. **Not in this run** (0 messages). |
| `/diagnostics` | every message (6 Hz) | `status`: list of `{name, level (0 OK, 1 WARN, 2 ERROR, 3 STALE), message, hardware_id, values {key: text}}`. Names: `mtx_nav2/drive_bridge`, `mtx_nav2/web_ui`, `lifecycle_manager_navigation: Nav2 Health`, and per camera `cam_N: image`, `cam_N: image_arrival`, `cam_N: acquisition error`, `cam_N: image_raw topic status` |
| `/rosout` | every message (170 per run) | `stamp`, `level` (10 DEBUG, 20 INFO, 30 WARN, 40 ERROR, 50 FATAL), `name` (node), `msg`. Nodes: rosbag2_recorder, cam_0/1/2, ground_filter, command_arbiter, controller_server, web_ui, velocity_filter. Levels in this run: INFO and WARN only. |

### Motion
| Topic | Sent | Fields |
|---|---|---|
| `/mtx/odom` | 10 Hz (recorded 100 Hz) | `x`, `y` (m, frame `odom`), `qz`, `qw` (heading as quaternion; `yawFromQuaternion(qz, qw)` gives radians), `linear_x` (m/s), `angular_z` (rad/s) |
| `/mtx/cmd_vel_autonomy` | 10 Hz (13 Hz) | `linear_x`, `linear_y` (m/s), `angular_z` (rad/s): what autonomy commanded |
| `/mtx/drive_command` | 10 Hz (45 Hz), plus at once when `source` changes | `x` steer, `y` throttle, `z` pivot (counts, −1000..1000), `source` (`"manual"` or `"autonomy"` in this run) |

### Map and navigation (all positions in metres)
| Topic | Sent | Fields |
|---|---|---|
| `/plan` | every message | `poses`: `[[x, y], …]` in `odom`. The last point is the end of the plan. **Not in this run** (0 messages), so there is no planned path to draw. |
| `/dlio/odom_node/path` | 0.5 Hz (9 Hz) | `poses`: `[[x, y], …]` in `odom`, the driven path so far (grows to about 1700 points) |
| `/local_costmap/published_footprint` | 2 Hz (5 Hz) | `points`: 4 corners `[[x, y], …]` in `odom` |
| `/mtx/nav/stop_zone`, `/mtx/nav/slowdown_zone` | 1 Hz (13 Hz) | `points` in **`base_link`** (relative to the vehicle: x forward, y left). To draw them on the map, rotate by the vehicle heading and add the `/mtx/odom` position. |
| `/global_costmap/costmap` | every message (~0.8 Hz) | grid, 280 × 280 cells, 0.5 m per cell |
| `/local_costmap/costmap` | every message (~1.7 Hz) | grid, 250 × 250 cells, 0.2 m per cell, moves with the vehicle |
| `/local_costmap/voxel_layer` | every message (~1.7 Hz) | grid as above, obstacles from LiDAR only (0 or 100) |

**Grids:** `width`, `height`, `resolution` (m per cell), `origin_x`, `origin_y` (position of cell row 0, column 0 in `odom`), `png`.
`await decodeGrid(d)` gives `values[row * width + col]`: 0 free … 100 occupied, −1 unknown.
Row 0 is at `origin_y`, so flip vertically when drawing on a canvas (y up). Cell (col, row) is at
`x = origin_x + (col + 0.5) * resolution`, `y = origin_y + (row + 0.5) * resolution`.

### Sensors
| Topic | Sent | Fields |
|---|---|---|
| `/cam_N/image_raw` (N = 0, 1, 2) | only the camera you selected, 2 fps by default (`setCamera`, `setCameraRate` up to 10) (19 Hz recorded; 0.5 Hz on the slim bag) | `jpeg` (use `cameraSrc(d)` as `<img src>`, 640 px wide), recorded `width` 2048, `height` 1536, `encoding` `mono8`, `frame_id`, `stamp` |
| `/cam_N/meta` | 1 Hz each (19 Hz) | `exposure_time` (µs), `max_exposure_time`, `gain`, `brightness`, `camera_time` (the camera's own counter, not a date) |
| `/ouster/telemetry` | 1 Hz (630 Hz), plus at once on status change | `thermal_shutdown` (0 normal, 1 imminent), `shot_limiting` (0 normal, 1 imminent, 2–9 reduction steps), `countdown_thermal_shutdown`, `countdown_shot_limiting` |

### Topic rates (measured by the bridge, not recorded)
For the Sensors page table. Sent once a second as its own message type, not as a topic:
```js
cavs.onTopicRates((r) => {
  const odom = r.rates["/mtx/odom"];       // { hz: 99.6, last_msg_s: 0.021, stamp_delay_s: 0.0027 }
});
cavs.topicRates                            // latest message, or null
```
- `rates` has every topic in section 4 except `/rosout`, plus `/ouster/points`, `/ouster/imu` and `/dlio/odom_node/odom`.
  Those three are only counted, never sent.
- `hz`: messages per second over the last `window_s` (5) seconds. A topic that stops decays towards 0.
- `last_msg_s`: seconds since its last message.
- `stamp_delay_s`: median of (arrival time − recorded `header.stamp`). It is `null` for topics without a header and for camera stamps, which use the camera's own clock.
- All times are bag time (the player's `/clock`), so they stay right if the bag plays faster or slower.
- An entry is `null` if no message has arrived yet (`/mtx/estop` and `/plan` are rare).
- Cameras are only measured while someone views them. The others are listed in `not_subscribed` with a `null` entry, so show "not viewed" for them, not red.
- On the slim bag, `/ouster/points` is not recorded, so its entry stays `null`.

---

## 5. Things that will surprise you

- **The run loops every 85 s.** Stamps jump back to the start and you get `playback restart` (`cavs.onRestart`). Clear logs, paths and tables then.
- **Camera images are real now** (the old bag's were all white). Camera `stamp` is a normal date now too; only `camera_time` in `/cam_N/meta` is the camera's own counter.
- **No plan, no e-stop, no collision monitor.** `/plan`, `/mtx/estop` and `/mtx/nav/collision_monitor_state` have no messages in this run. Pages must handle "nothing received" for them.
- **No GPS, no waypoint list.** Positions are metres from the start, in frame `odom` (the vehicle ends about 11 m from where it started). The goal is not recorded (`/goal_pose` is empty).
- **This run has faults**: camera `image` diagnostics at WARN and ERROR ("incompletes / drops too high"), the safety filter holding with `no_cmd`, and 19 WARN lines in `/rosout`.
- **Only one run.** A "past runs" list can only show `hopefully_fixed_0` for now.

## 6. Team rules for what to show (from the client)

- **Show recorded values, not calculated ones (C-021).** Display fields as they come. Formatting is fine (units, rounding, clock time, colour by recorded status/level). Values the bag doesn't contain are not, unless the team agrees on them first. Examples: distance travelled, distance to goal, event counts, "2.9 s ago". The one exception is the topic rates message (measured Hz, last message, stamp delay), measured by the bridge for the Sensors table from the Checkpoint 2 sketch. It still needs the client's OK.
- **Default camera is 2 (C-013).** Keep the light theme (C-014). Visual alerts only, no sounds (C-015).
- **Occupancy grid instead of point clouds (C-016).** Point clouds are never sent to the browser.

## 7. Not in the stream yet (ask Zeenat)

| Needed by | What | Status |
|---|---|---|
| Sensors, Faults (topic rate table) | measured Hz, last-message age, stamp delay per topic, incl. `/ouster/points`, `/ouster/imu`, `/dlio/odom_node/odom` | works now: `cavs.onTopicRates` (section 4). Don't compute rates from the stream yourself: it is throttled, so you'd get the bridge's send rates. |
| Settings → camera rate | | works now: `setCameraRate(hz)`, 0.2–10 fps (the recording is ~19 fps) |
| Logs → past runs | list of bags | only one bag so far |

If you need another topic or field, ask Zeenat: it's one line in [bridge/topics.py](bridge/topics.py).
The topics recorded in the bag are listed in `Dataset/HCI-bag-v2/metadata.yaml`.
