# User Guide

**Team CAVS-1**  
Zeenat Islam · Nathan Hester · Grace Grinnell · Brody Pennington · Caleb Stockton  
*CSE 4663/6663 · Human-Computer Interaction · Fall 2026*

**Contents**

1. [How it works](#1-how-it-works)
2. [Install and start it](#2-install-and-start-it)
3. [The screen layout](#3-the-screen-layout)
4. [Home](#4-home)
5. [Map](#5-map)
6. [Logs](#6-logs)
7. [Sensors and Faults](#7-sensors-and-faults)
8. [Settings](#8-settings)
9. [Good to know](#9-good-to-know)
10. [Troubleshooting](#10-troubleshooting)
11. [Quick reference](#11-quick-reference)

The CAVS-1 dashboard is a browser dashboard for watching an autonomous vehicle test. It shows what the vehicle
is doing: drive mode, camera, position and path, obstacles, system health and log messages. It runs on a laptop
or on the vehicle's MTX computer and opens in any browser.

Right now it replays a **recorded test run** (a ROS 2 bag) in a loop, as if it were live. The run is
`hopefully_fixed_0`, 85 seconds long, recorded by CAVS on 16 Nov 2026.

![The Home page](User_Guide_img/01_home.png)

**What it does not do**

- It never controls the vehicle. The dashboard only reads data. The **E-STOP** button in the header is shown
  but not connected; always use the vehicle's own e-stops.
- It shows values exactly as the vehicle recorded them. Nothing is calculated, except the message rates the
  bridge measures for the Sensors and Faults pages.

---

## 1. How it works

![How CAVS-1 works: the recorded run is replayed by cavs-player, cavs-bridge passes the needed values to the dashboard in the browser](User_Guide_img/00_how_it_works.svg)

1. **cavs-player** reads the recorded test run and plays it back in a loop, at the speed it was recorded, as if
   the vehicle were driving now.
2. **cavs-bridge** listens to it, keeps only the values the dashboard shows, and sends them to every open
   dashboard over a websocket on port 8765. It also serves the dashboard page itself.
3. **The dashboard** opens in any browser. More people can watch at the same time from a tablet or laptop on
   the same network.

Both parts run in **Podman**, a free tool that runs small Linux "containers". You don't need ROS or any
programming tools. The bridge also serves the dashboard itself, so there is nothing else to install.

---

## 2. Install and start it

### What you need
- A computer with Windows 10/11, macOS, or Linux, at least 8 GB of memory and about 10 GB free disk
  (35 GB if you also download the full recording).
- [Podman Desktop](https://podman-desktop.io) (Windows, macOS) or Podman 4+ (Linux).
- Git, to get the project: `git clone https://github.com/islamzee/HCI_CAVS_1.git`.
- A current browser (Firefox, Chrome, Edge or Safari).

The project comes with a **small copy of the recording** (`Dataset/HCI-bag-v2_slim`, 236 MB). It has every
value the dashboard shows, but camera images change only every 2 seconds. For the full recording, see
[2.3](#23-optional-the-full-recording).

### 2.1 Windows

1. **Install Podman Desktop** from https://podman-desktop.io and open it once. Accept its offer to set up WSL
   and a Podman machine. Windows may ask to restart.
2. **Get the project**: clone it, for example to `C:\HCI_CAVS_1`. Keep it out of OneDrive.
3. **Double-click `Implementation\start-windows.bat`.**
   - The first start downloads about 1 GB, so give it a few minutes.
   - The window checks each step and says what to do if something is wrong.
   - When it's ready, your browser opens the dashboard at **http://localhost:8765/dashboard/**.
4. **To stop**, double-click `Implementation\stop-windows.bat`.

To update later: `git pull`, then run `start-windows.bat` again.

### 2.2 macOS

In the Terminal, once:
```
brew install podman
podman machine init --cpus 6 --memory 8192 --disk-size 40
podman machine start
cd HCI_CAVS_1/Implementation
./pod.sh build
```
Then, every time:
```
cd HCI_CAVS_1/Implementation
./pod.sh up          # start; prints which recording it uses
./pod.sh down        # stop
```
Open **http://localhost:8765/dashboard/**.

After a restart of the Mac, run `podman machine start` before `./pod.sh up`.

### 2.3 Optional: the full recording

The full recording (22.6 GB, all camera frames and LiDAR data) is too large for GitHub and is shared separately.
Follow [Dataset/HCI-bag-v2/README.md](../../Dataset/HCI-bag-v2/README.md): download `hopefully_fixed_0.mcap` into
`Dataset/HCI-bag-v2/`. The start scripts check that the file is complete and use it automatically. Without it,
they use the small copy.

### 2.4 On the MTX (the vehicle's computer)

The MTX has no internet, so the program is brought over on a hard disk. Step-by-step instructions, including which
file to copy for the MTX's processor type, are in [MTX_Setup/MTX_Setup_v2.md](../MTX_Setup/MTX_Setup_v2.md). In short:

1. Copy the ready-made `MTX_transfer` folder (program image for both processor types, the `Implementation` folder,
   and Podman in case the MTX has none) to the hard disk.
2. On the MTX, load the image (`podman load`), copy `pod.env.example` to `pod.env` and set `BAG_DIR` to the
   recording on the MTX.
3. `./pod.sh up`, then open http://localhost:8765/dashboard/ on the MTX, or `http://<MTX address>:8765/dashboard/`
   from a tablet or laptop on the same network.
4. **Always `./pod.sh down` when you're done**: the MTX is the vehicle's computer.

The dashboard is laid out for the MTX's 1024 × 768 touchscreen (Firefox at 67 % zoom). It also fits larger screens.

### 2.5 Linux server

For a shared server that several people open in their browsers, see [Server_Setup_v1.md](../Server_Setup_v1.md)
(Docker or Podman).

### 2.6 Check that it works

Open **http://localhost:8765/** (without `/dashboard/`). This is the **probe page**, a plain check of the data
stream. You should see a camera picture, an obstacle grid and a table of values whose counts keep going up.

![Probe page](User_Guide_img/11_probe.png)

In the dashboard, the header must show **● LIVE**. If it says **CONNECTING** or **NOT CONNECTED**, see
[Troubleshooting](#10-troubleshooting).

---

## 3. The screen layout

Every page has the same header at the top and the same menu at the bottom.

### Header

![Header](User_Guide_img/02_header.png)

| Part | What it shows |
|---|---|
| **● LIVE** · bag playback · *name* | Connected to the data stream, and which recording is playing. **● CONNECTING** or **○ NOT CONNECTED** means no data is arriving. |
| **SAFETY FILTER** | **OK** (green): the vehicle's safety filter passes drive commands. **INHIBIT** (amber): it is holding the vehicle, for example because no drive command arrives. |
| **NAV2** | The navigation software: **Active** (green), or WARN / ERROR / STALE with the colour of its level. |
| **DRIVE BRIDGE** | The link to the vehicle's motors: **LIVE** when it is sending commands. |
| **E-STOP** | **Clear** (green) or **Latched** (red), as the vehicle reports it. |
| **E-STOP button** | Greyed out and marked *not connected*: the dashboard can't stop the vehicle. Use the vehicle's own e-stop. |
| Clock and date | The time **in the recording** (Central time), not the time now. Switch between 12 and 24-hour in Settings. |

### Bottom menu and alert

![Bottom menu](User_Guide_img/03_bottom.png)

- **Home, Map, Sensors, Logs, Faults, Settings** open the pages. The page you're on is filled in maroon. The
  buttons are large enough for a touchscreen.
- On the right is the **alert summary**: the most serious active fault, in amber (warning) or red (critical),
  with "(+N more)" when there are several. It lists the same faults as the Faults page. **Hover over it** with
  the mouse to see all of them, and **click it** (›) to open the Faults page.
  **◇ No Active Alerts** means nothing is wrong.

---

## 4. Home

The overview: everything an operator needs at a glance, in six panels.

![Home](User_Guide_img/01_home.png)

| Panel | What it shows | What you can do |
|---|---|---|
| **Drive status** | Drive mode in the box: **MANUAL** (joystick), **AUTONOMY** (self-driving) or **ESTOP**. Below: speed, commanded speed and turn, and who is in control (command source). | — |
| **Camera** | The selected camera's picture, with its name, size and format. | **CAM 0 / CAM 1 / CAM 2** switch the camera for this browser. The starting camera and the frame rate are in Settings. |
| **Navigation** | Top-down map: the path driven so far (solid line), the planned path (dashed, when there is one), obstacles (red), the start point and the vehicle (blue marker, pointing the way it faces). Dashed circles show distance from the vehicle every 10 m. | — (the Map page has the interactive version) |
| **Systems health** | Safety filter, Nav2 and drive bridge with a coloured dot (green OK, amber warning, red error), and how old the latest odometry, LiDAR and command data are. | — |
| **LiDAR · occupancy grid** | Obstacles close to the vehicle seen by the LiDAR: red cells are occupied. The vehicle is in the middle, front up. | Area shown and cell size: see Settings. |
| **Event log** | Warnings and errors, newest first, with time, level, source and message. | **View full log ›** opens Logs. **Clear** empties this list, and with it the Map page's pins (they share the list). |

The occupancy grid shows 1 m around the vehicle by default, which is often empty. With **Occupancy grid view**
set to 10 m in Settings, it looks like this:

![Occupancy grid at 10 m](User_Guide_img/01b_home_grid10.png)

---

## 5. Map

A larger, interactive map of the run, with markers ("pins") where problems happened.

![Map](User_Guide_img/04_map.png)

**Left side**

- **Recorded bag time**: the time in the recording, the run name and date.
- **Vehicle**: current speed. Click it to follow the vehicle.
- **Position**: position in metres from the start. Click it to fit the whole route in view.
- **Plan End**: the end of the planned path. Shows *waiting…* when the vehicle has no plan, as in this recording.
- **Safety / Warnings / Errors**: click to show or hide each kind of pin. Safety also shows whether the
  safety filter is OK.
- **Pin view filter**: **Faults** shows pins for faults, **Logs** shows pins for log messages.

**Map area**

- Buttons at the top switch layers on and off: **Global Costmap** and **Local Costmap** (obstacles),
  **Safety Zones** (the slowdown and stop zones in front of the vehicle), **Footprint** (the vehicle's outline).
- **Fit Route** keeps the whole route in view. **Follow** keeps the vehicle in the middle.
- **Drag** to move the map, **scroll** to zoom. Dashed circles mark distance from the vehicle.
- **Pins** (triangles on the route) mark where a fault or log message happened: blue safety, amber warning,
  red error. **Click a pin** to open a small window listing what happened there. You can drag it by its
  top bar, close it with ✕ or Esc, or open the full Faults or Logs page from it. In Logs mode,
  **Oldest first / Newest first** changes the order. **Clear Pins** removes all pins, and also empties the
  event log on Home (they share the list).

With the pin view filter on **Logs**:

![Map with log pins](User_Guide_img/05_map_logs.png)

---

## 6. Logs

### Past runs

![Past runs](User_Guide_img/06_logs_runs.png)

One row per recording: name, date, start time, duration, number of messages and ROS version, all read from
the recording itself. **Click the run name** to open its log.

**Deleting**: tick runs and press **Delete selected**, then confirm. This only hides the run in *this* browser.
The recording itself is not deleted. **Restore deleted logs** brings them back.

### Run detail

![Run log](User_Guide_img/07_logs_detail.png)

Every log message of the run (`/rosout`): time, level, node (the program that wrote it) and message.

- **Level buttons** (DEBUG, INFO, WARN, ERROR) and **node buttons** show or hide those lines. Blue means shown.
  By default INFO, WARN, ERROR and **all other nodes** are on.
- The count at the top right shows how many lines match.
- **Delete log** hides this run (as above). **‹ Past runs** goes back.

The **node buttons** group the programs that write log messages:

| Button | Programs | What they write |
|---|---|---|
| **rosbag2_recorder** | The tool that recorded the run | At the start, one line for each topic it records ("Subscribed to topic …"). |
| **cam_0–2** | The three camera drivers | Every 5 seconds, each camera's frame rate ("IN: 19.20 Hz OUT: 19.00 Hz drop 0%"), as a warning when frames were incomplete or skipped. |
| **all other nodes** | The vehicle's own software: command_arbiter (who drives), controller_server (path following), velocity_filter (safety filter), ground_filter (LiDAR obstacles) and web_ui | What the vehicle did and warned about: mode changes, goals, the safety filter, obstacles. |

The recorder and camera lines are many and say little about how the vehicle drove, so they are hidden at first.

The log collects lines from the moment the dashboard opens: the bridge sends the last 200 lines when a browser
connects, then every new one. When the recording loops back to the start, the list starts again.

---

## 7. Sensors and Faults

### Sensors

Is the sensor data coming in, and what did the sensors report?

![Sensors](User_Guide_img/08_sensors.png)

- **Left**: the camera, or the LiDAR occupancy grid. **CAM 0 / CAM 1 / CAM 2 / OCCUPANCY GRID** switch between
  them. The camera starts on the *Default camera* from Settings.
- **Topic rates**: for each sensor topic, the rate it was recorded at (**Expected**) and what is arriving now:
  messages per second (**Measured**), time since the last message (**Last msg**) and how late messages arrive
  after the vehicle stamped them (**Delay**). The bridge measures these over the last 5 seconds; they are the
  only calculated values in the dashboard.
    - A row turns **amber** when the rate is under the share of expected set in Settings, or the delay is over
      the limit, and **red** when no message has arrived for longer than the limit. The key is at the top right.
    - Cameras you aren't viewing show *not viewed*: only the selected camera is measured.
- **Sensor health**: what the safety filter recorded: whether it is holding the vehicle and why, how old its
  latest LiDAR, odometry, command and TF data are, and the timestamp delay. Below: the LiDAR's thermal and
  shot-limiting status.

With **OCCUPANCY GRID** selected, the left side shows the same grid as Home, larger:

![Sensors with the occupancy grid](User_Guide_img/08b_sensors_grid.png)

### Faults

What is wrong now, and what went wrong before.

![Faults](User_Guide_img/09_faults.png)

- **Active faults**: one row per current problem, worst first: level (**CRITICAL** red, **WARNING** amber),
  since when, where it comes from, the fault, the recorded value and the limit. It covers the e-stop, the
  safety filter and its data ages, `/diagnostics` (for example a camera's dropped frames), the collision
  monitor, the LiDAR's temperature, and the topic rates from the Sensors page. The line under the table repeats
  the limits from Settings.
- **Fault history**: when each fault started and **CLEARED**, plus warning and error messages from the log,
  newest first. **Clear** empties it: press it twice to confirm. The log itself is not changed.
- Faults are followed from the moment the dashboard opens, on every page, so the history is complete even if
  you were on another page. When the recording loops back to the start, both lists start again.

The alert at the bottom right shows the same faults. Click it to come to this page.

---

## 8. Settings

![Settings](User_Guide_img/10_settings.png)

Settings are saved **in this browser only**. Another browser or computer keeps its own. **Reset to defaults**
(top right) is blue when something differs from the defaults.

| Setting | What it does | Default |
|---|---|---|
| **System time format** | 12 or 24-hour clock on every page. Beside it: the current time in the recording. | 24 HR |
| **Camera frame rate** | Camera pictures per second sent to this browser, 0.2 to 10. Higher uses more network. | 2 FPS |
| **Default camera** | Camera shown when the dashboard opens. | CAM 1 |
| **Occupancy grid resolution** | Cell size on the occupancy grid (Home and Sensors). "Recorded" is the vehicle's own 0.2 m. Bigger cells are drawn occupied if any cell inside is occupied, so obstacles are never hidden. | Recorded |
| **Occupancy grid view** | Metres shown around the vehicle on the occupancy grid (Home and Sensors): 1, 2, 5, 10 or 15 m. | 1 m |

**Fault thresholds** decide when a value counts as a fault, and its colour, on the Sensors and Faults pages and in
the alert at the bottom right:

| Threshold | Meaning | Default |
|---|---|---|
| **Critical · no messages from vehicle** | No data for longer than this: the vehicle is treated as disconnected. | 500 ms |
| **Warning · timestamp delay over** | Data arrives later than this after the vehicle stamped it. | 200 ms |
| **Warning · message rate below** | Data arrives at less than this share of its normal rate. | 50 % |
| **Warning · safety false positive** | Show a warning when the safety filter holds the vehicle. | On |

A number is saved when you press Enter or leave the box. **Esc** puts the saved value back. A value outside the
allowed range turns the box red with "Not saved" and the range to use.

---

## 9. Good to know

- **It's a recording on a loop.** Every 85 seconds the data jumps back to the start. The path, logs and pins
  start again.
- **Times are recording times**, in Central time (16 Nov 2026, from 16:19:30). They are not the current time.
- **Some data is missing from this recording**, and the dashboard shows that as waiting or empty rather than an
  error: there is no planned path (`/plan`), no separate e-stop message (`/mtx/estop`) and no collision-monitor
  state. The alert "collision monitor – no state yet" comes from the vehicle itself.
- **This recording has real faults**: camera image problems ("incomplete frames, dropped frames"), the safety
  filter holding with "no drive command", the LiDAR point cloud (`/ouster/points`) arriving about 230 ms after
  its timestamp, and warning messages in the log.
- **On the small copy of the recording**, camera pictures come only every 2 seconds and there is no LiDAR point
  cloud. So Sensors and Faults show the selected camera's message rate as low or missing, and `/ouster/points`
  as *no message received*. That is the small copy, not the vehicle; the full recording doesn't show this.
- **Several people can watch at once.** Anyone on the same network can open `http://<computer's address>:8765/dashboard/`.
  Each browser picks its own camera and settings.

---

## 10. Troubleshooting

| What you see | What to do |
|---|---|
| Header says **CONNECTING** or **NOT CONNECTED** | The pod isn't running. Windows: run `start-windows.bat`. macOS/Linux: `./pod.sh up`. Check `./pod.sh status`. |
| The browser can't open `localhost:8765` | Disconnect any VPN and start again. Try `http://127.0.0.1:8765/`. On Windows, restart the Podman machine in Podman Desktop. |
| The Windows start window shows an error | Follow its hint. It saves the details to `Implementation\cavs-diagnose.txt`; send that file to Zeenat. |
| "Virtualization is not enabled" (Windows) | Turn on virtualization (Intel VT-x / AMD-V) in the BIOS, then restart. |
| Camera shows *No image available* | Wait a few seconds. With the small copy of the recording, pictures change only every 2 s. Try another camera. |
| Some panels stay empty, others work | That recording doesn't contain those values (see [Good to know](#9-good-to-know)). Nothing to fix. |
| `./pod.sh up` says the pod already exists | `./pod.sh down`, then `./pod.sh up`. |
| On the MTX it says it uses `HCI-bag-v2_slim` instead of the MTX's recording | `pod.env` wasn't read: check the file name and that it is next to `pod.sh`. |
| On the MTX: "exec format error" | The wrong image for the MTX's processor type. See [MTX_Setup_v2.md](../MTX_Setup/MTX_Setup_v2.md) step 2. |
| See what the player or bridge is doing | `./pod.sh logs player` or `./pod.sh logs bridge` (Windows: `podman logs cavs-player`). |

---

## 11. Quick reference

| | |
|---|---|
| Dashboard | http://localhost:8765/dashboard/ |
| Probe page (data check) | http://localhost:8765/ |
| Message counts | http://localhost:8765/stats |
| Start / stop (Windows) | `start-windows.bat` / `stop-windows.bat` |
| Start / stop (macOS, Linux) | `./pod.sh up` / `./pod.sh down` |
| Restart, status | `./pod.sh restart`, `./pod.sh status` |
| Another recording | `BAG_DIR=/path/to/bag ./pod.sh up` |
| Slower playback | `RATE=0.5 ./pod.sh up` |
