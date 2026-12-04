# Dashboard sketch — notes

Author: Zeenat Islam

Current version: Zeenat_Dashboard_Sketch_v1.pdf (in Sketches/Finalized_Sketches)

## 1 Oct 2026 — v1
- Purpose: client-facing sketches of the Dashboard page (Zeenat's assignment in Finalized-list-of-sketches.txt).
- Use case: post-run review of a completed autonomy run. Data source: offline replay of the recorded bag (no live ROS connection).
- Pages: cover, 1 run overview, 2 event review, 3 fault drill-down, 4 navigation to Path Planning (Nathan), Faults and Sensors (Caleb), Run Logs (Chuck).
- All values come from Dataset/autonomy_demo/autonomy_demo_0.mcap: 72.1 s run, 29.2 m driven, max 2.2 m/s, autonomy 8.2 to 64.7 s, operator STOP and software e-stop at 64.7 s, e-stop cleared at 67.5 s, goal (14.5, -12.3) not reached.
- Sensor rates: LiDAR 10.0 Hz, cameras 19.1 / 19.1 / 18.9 Hz, DLIO odometry 99.9 Hz, IMU 99.8 Hz. No GPS topic in this bag.
- Camera 2 has two frame gaps above 158 ms (265 ms at 17.9 s, 170 ms at 65.8 s). No LiDAR dropouts were found. The injected GPS / LiDAR dropout faults described in the course slide do not appear in this copy of the bag.
- data.json holds the odometry trace and final plan extracted from the bag; make_dashboard_sketch.py regenerates the HTML.

## Client notes (received 1 Oct 2026)
- C-001 No tablets. The interface is hosted on a CAVS server.
- C-002 No vehicle control from the interface. A person is always in the vehicle and takes control.
- C-003 Three cameras are the only sensors in scope.
- C-004 No 3D mapping. Streaming image data uses too much bandwidth.
- C-005 The team manages the switch from automated to manual driving: stop the vehicle when any listed trigger fires.
- C-006 Any approach is acceptable, but it has to be efficient.
- C-007 CAVS can host the interface for testing with 3 days' notice.

## 1 Oct 2026 — v2
- Reframed from a tablet post-run review to a server-hosted supervisory monitor (desktop browser) with automatic stop triggers, plus post-run review (C-001, C-005).
- No drive controls (C-002). Sensor health reduced to the 3 cameras plus localization for the 2D map (C-003). 2D route only, camera previews at 1 frame/s instead of video (C-004, C-006).
- Trigger list T1–T7. STOP triggers publish /mtx/estop = true once from a trigger monitor node beside the vehicle stack. ALERT triggers only flag.
- Replaying autonomy_demo_0 against the list: T1 fires at 17.9 s (Camera 2, 265 ms gap), T2 at 23.6 s (Camera 2 at 14 frames in 1 s), T1 again at 65.8 s. T3, T4, T5 never fire (max camera gap 265 ms, no odometry gaps, autonomy_cmd_fresh stays true during autonomy). The actual run was stopped by the operator at 64.7 s.
- Measured sizes: each camera frame 2048 x 1536 mono8 = 3.1 MB, each Ouster point cloud 6.3 MB. Raw data ≈ 179 MB/s cameras + 63 MB/s LiDAR. Planned browser feed ≈ 50 kB/s.
- Observation: every camera frame checked in this bag is saturated white (pixel values 247–255). A blank-image trigger would fire for the whole run; confirm with CAVS whether the camera images in the provided bag are usable.
- Pages: cover, 1 live normal, 2 live trigger fired, 3 run review, 4 trigger list, 5 data budget, 6 navigation.
- To test on the CAVS server, request hosting at least 3 days ahead (C-007).

## Client / team note (received 1 Oct 2026)
- C-008 The ROS bag is the backend, and the session should mock a live session: the UI shows the bag's own recording date and time as the current time.

## 1 Oct 2026 — v3
- Live clock in the top bar shows the bag's recorded wall-clock time, advancing with playback: Fri 11 Sep 2026, 11:45:48 to 11:47:00 CDT (bag start epoch 1789145148.16, UTC-5) (C-008).
- Event log, trigger states, trigger table, STOP banner, timeline axis and the review comparison all use clock time (STOP trigger at 11:46:06, operator STOP at 11:46:52).
- Top bar reads "source: bag playback". Data-budget page shows ROS 2 bag playback standing in for the vehicle.

## Client note (received 2 Oct 2026)
- C-009 Do not stream raw LiDAR data to the web interface (computational overhead). LiDAR may be shown as a processed image or lightweight representation, such as an occupancy grid or 2D image, if processing and display overhead stays low.

## 2 Oct 2026 — v4
- Live dashboard: new LiDAR panel showing the occupancy grid centred on the vehicle, with a Grid / Panorama switch (C-009).
- New page 4, LiDAR view: occupancy grid plus the 360° LiDAR reflectivity panorama, with how each view is produced.
- Occupancy grid = /local_costmap/costmap, already produced by Nav2 from the LiDAR: 150 x 150 cells, 0.2 m (30 x 30 m), 1.69 updates/s, max gap 0.61 s. 22.5 kB per message; PNG 0.3–1.3 kB; encode 0.17 ms.
- Panorama = /ouster/reflec_image, already produced by the Ouster driver: 1024 x 128 mono16, 9.9 Hz. JPEG ≈ 22–25 kB; encode 0.5 ms. Sent at 1 frame/s only while the panel is open.
- Raw /ouster/points (6.3 MB per scan, 10 Hz) is never sent to the browser.
- Feed health now lists LiDAR (/ouster/points 10.0 Hz, no dropouts) and the LiDAR grid (1.7 Hz).
- Data budget: ≈ 50–75 kB/s to the browser.
- The LiDAR panorama shows real scenery (trees, a building, ground), unlike the camera frames in this bag, which are saturated white.
- lidar_preview/ holds the grid and panorama images rendered from the bag and their measurements (info.json); the v4 script embeds them.

## 6 Oct 2026 — bag check
- Verified autonomy_demo_0 against the slide's "Data Available to You" list and the injected-fault list. Full results in Bag_Check_v1.md.
- Missing: GPS / map imagery reference, mission waypoints, usable camera images and calibration, GPS and LiDAR dropout faults. Partial: local path, system status. Camera lag is weak and on Camera 2 only.

## 6 Oct 2026 — inspection scripts
- All scripts used to inspect the bag are in bag_inspection/ (bag_reader.py plus 01–08), with README.md. All eight were rerun and reproduce the reported numbers. Output goes to bag_inspection/output/.
- 07_trigger_replay.py reports T1 at the moment the 158 ms limit is crossed: 18.11 s (11:46:06.3 CDT). The sketches show the gap start, 17.9 s (11:46:06.0).
- Moved bag_inspection/ to Dataset/bag_inspection/ (6 Oct 2026). bag_reader.py now finds the bag from the new location; scripts rerun and confirmed.

## 6 Oct 2026 — team sketch review
- Reviewed the team's dashboard sketch (Home page with Drive status, Front camera perception, Navigation/costmap, Systems health, LiDAR top view, Planned path, Upcoming waypoints) against the bag and latency. Full table in Team_Sketch_Review_v1.md.
- New useful topic found: /mtx/velocity_filter/status (SafetyStatus, 20 Hz) with ok flag, inhibit reasons and cmd/odom/tf/lidar data ages.

## 6 Oct 2026 — revised team sketch
- Team_Dashboard_Revised_v1.pdf: the team's Home layout kept, with every panel filled from autonomy_demo_0. Page 1 autonomy running (11:46:02), page 2 T1 stop fired (11:46:06.2), page 3 list of changes.
- Waypoint 1 inferred at about (27.6, 1.6) from the sharp turn in /plan (the plan runs start → WP 1 → goal). Team_Sketch_Review_v1.md updated.
- Panel data extracted to Zeenat_Dashboard_source/team_sketch/ (state.json, local and global costmap PNGs at 14.3 s and 18.1 s); generator make_team_dashboard_sketch_v1.py.

## 6 Oct 2026 — revised team sketch v2
- Instruction: keep nothing that needs to be calculated. Only fields recorded in the bag are shown.
- Header: Safety filter (/mtx/velocity_filter/status ok), Nav2 and Drive bridge (/diagnostics messages), E-stop (/mtx/estop). Localization and Comms removed.
- Removed as calculated: feed rates and gap labels, inferred waypoint 1, distances, driven-distance total, local path overlay (needs frame transform), automatic stop triggers T1–T7.
- Added from recorded fields: Stop state panel (/mtx/estop, arbiter e-stop and inhibit reasons, collision monitor), WARN/ERROR log panel (/rosout), vehicle footprint (/local_costmap/published_footprint), driven path (/dlio/odom_node/path).
- Page 2 now shows the recorded operator STOP and e-stop at 11:46:52.8.
- New extraction script Dataset/bag_inspection/09_direct_fields.py; data in Zeenat_Dashboard_source/direct/.

## 6 Oct 2026 — team menu sketches review
- Reviewed Map, Sensors, Faults, Past Logs and Log detail sketches. Suggested changes and navigation flow in Team_Menus_Review_v1.md.

## 6 Oct 2026 — LiDAR top view decision
- LiDAR top view uses only recorded grids: /local_costmap/costmap (or /local_costmap/voxel_layer) with /local_costmap/published_footprint. North-up, 30 × 30 m, 1.7 updates/s.
- Not considered: /ouster/scan (needs angle-to-position conversion) and /ouster/points (raw point cloud, ruled out by C-009).

## 6 Oct 2026 — revised team sketch v3
- LiDAR top view switched to the occupancy grid /local_costmap/voxel_layer (0 = free, 100 = occupied; only cells the LiDAR hit). /local_costmap/costmap is a cost map (adds 1–99 safety margin) in the same message format.
- 09_direct_fields.py now also exports the voxel layer. Navigation map still uses /global_costmap/costmap.

## 6 Oct 2026 — Sensors, Faults and Logs sketches
- Team_Pages_Sketch_v1.pdf, same style as Team_Dashboard_Revised_v3, recorded fields only.
- Sensors (11:46:02): 3 camera cards (image size, camera-clock image stamp, exposure, gain from /cam_N/meta); LiDAR occupancy grid (/local_costmap/voxel_layer) and reflectivity image (/ouster/reflec_image, full 16-bit range shown as 8-bit), LiDAR data age, Ouster thermal and shot-limiting flags.
- Faults (11:46:53): state changes (/mtx/estop, safety filter, collision monitor), then /rosout ERROR and WARN, newest first, with Map and Log links. No counts or "ago" times.
- Logs: past runs from metadata.yaml (one bag); run detail = /rosout lines with level, node, message and clock time, filters for level and node.
- Data from Dataset/bag_inspection/10_page_fields.py, copied to Zeenat_Dashboard_source/pages/.
- v2 (6 Oct 2026): Sensors LiDAR view is the occupancy grid only (/local_costmap/voxel_layer with footprint). Reflectivity image removed. LiDAR data age and Ouster thermal / shot-limiting flags kept beside the grid.
- v3 (6 Oct 2026): Sensors page in two columns: cameras stacked vertically on the left (image beside its fields), LiDAR occupancy grid on the right, same height.

## 13 Oct 2026 — ROS bag issues list for Dr. Hudson
- Dr. Hudson asked teams for a list of issues with the 2 ROS bags provided, to fix future bags. Team plans to submit Thursday afternoon before class.
- Draft: Dataset/ROS_Bag_Issues_v1.md. Bag 1 (autonomy_demo_0): 13 issues. Bag 2 section empty: only one bag is in Dataset/.
- v2 (13 Oct 2026): item 1 adds the full GPS check (no GPS message types, no GPS in topics or logs, Ouster NMEA/GPS input off); item 2 adds that odometry has no gap over 29 ms. Bag 2 section still empty (second bag not in Dataset/).
- v3 (13 Oct 2026): same list as Word file, Dataset/ROS_Bag_Issues_v3.docx (landscape, Times New Roman). v2 .md moved to Dataset/_Archive.
- v4 (13 Oct 2026): 'Evidence' column renamed 'Finding'; 'Request for future bags' column removed.
- v5 (13 Oct 2026): built from the edited v4 (title, single 'Bag: autonomy_demo_0' heading, no Prepared by / For / Bag 2). Finding column expanded with counts, rates, times and topic names for all 13 issues. Correction: 9 lifecycle transition_event topics (v4 said 11); 23 of 85 topics have 0 messages.
- v6 (13 Oct 2026): Finding column as bullet points (same content as v5).
- v7 (13 Oct 2026): removed issues 11 (short run with one manual stop) and 12 (large file); Empty topics renumbered 11.

## Client feedback from Checkpoint 1 (notes received 13 Oct 2026, Checkpoint-1/CAVS Notes.pdf)
- C-010 Would be helpful to have a log system and be able to clear it.
- C-011 Ability to configure Hz.
- C-012 Need to work on settings.
- C-013 Prefers buttons, default to camera 2.
- C-014 Keep lighter color scheme or toggle for light mode due to sun.
- C-015 Stick to visuals, vehicle too loud to hear anything from interface.
- C-016 They do have coregistered lidar and camera, render an occupancy grid instead of lidar because of computational intensity.
- C-017 Resolution changes, square meter.
- C-018 There aren't any faults in the current data, they're going to get us a bag with faults in it.
- C-019 Two types of problems, one that cascades or one that stays hidden.
- C-020 Define multiple points (A, B, C) and it calculates intermediate points, but generally just a goal point: starts at 0, 0, goal of about 100, 100.
- C-021 A lot of high level derived information, good but heavy workload; look at the data closer, mostly raw data.

## 20 Oct 2026 — dashboard changes
- Checkpoint-1/Dashboard_Changes_v1.md maps C-010 to C-021 to dashboard changes, what the revised sketches already cover, and what is still to add.
- 20 Oct 2026: Home sketch suggestions in Checkpoint-1/Home_Sketch_Suggestions_v1.md.
- 20 Oct 2026: Home_Sketch_v1 (.pdf, .png) redraws the team Home sketch with the Checkpoint 1 changes (C-010 to C-021): 6 panels, recorded values at 11:46:02, CAM 0/1/2 buttons with CAM 2 default, occupancy grid with cell size and area, event log with Clear, light/dark toggle, no GPS/COMMS/BATTERY. Generator make_home_sketch_v1.py (uses direct/ and pages/).
- v2 (20 Oct 2026): occupancy grid panel gets grid lines every 1 m and bold lines every 5 m; legend lists cell size, line spacing and area.
- v3 (20 Oct 2026): Systems Health keeps status dots only on recorded statuses (safety filter ok flag, Nav2 and drive bridge diagnostics level). Odometry, LiDAR and command ages shown as recorded values with no dot, one decimal (0.4, 5.8, 48.8 ms).
- v4 (20 Oct 2026): light/dark mode switch removed from the header; light theme only.
- 22 Oct 2026: Home_Sketch_v4.svg added for Figma (vector, 1640 × 1064, text outlined as shapes).
- 27 Oct 2026: Figma prototyping. Sensors_v1, Faults_v1, Logs_Past_Runs_v1 and Logs_Run_Detail_v1 exported as SVG (screens from Team_Pages_Sketch_v3, scaled to 1640 wide). Figma_Navigation_Guide_v1.md: frames, hotspots, bottom-bar component, link table, flow start. Map and Settings screens not drawn yet; Sensors/Faults/Logs still in the earlier style.

## 9 Nov 2026 — implementation: bag replay in Podman + websocket bridge
- New folder Implementation/ (README.md there). Podman pod "cavs": cavs-player runs `ros2 bag play --loop` on autonomy_demo_0 (dashboard topics only); cavs-bridge (rclpy) streams recorded fields as JSON on ws://localhost:8765/. Probe page at http://localhost:8765/.
- Custom message packages (mtx_nav2_msgs, flir_camera_msgs, ouster_sensor_msgs) rebuilt from the schemas embedded in the .mcap, so the player can publish them.
- Per-browser camera choice (default CAM 2, C-013) and camera Hz 0.2–10 (C-011). Grids sent as lossless PNG of cell values; colours set in the browser.
- Measured: player keeps real time; 42.8 kB/s to one browser (within the 50–75 kB/s budget); loop and camera switching work. Camera frames white, as recorded (bag issue 3).
- Next: dashboard UI (Home first) connecting to the websocket.

## 9 Nov 2026 — team setup (Windows + macOS)
- Bag removed from the unpushed commit "dataset exploration" (GitHub limit 100 MB/file); file kept on disk. .gitignore (*.mcap, .DS_Store) and .gitattributes (LF for scripts used in Linux containers) added.
- Implementation/cavs-pod.yaml: `podman kube play` pod, same on Windows and macOS; bag mounted from the named volume "cavs-bag".
- .github/workflows/container.yml: builds the image for amd64 + arm64 and publishes to ghcr.io/islamzee/hci_cavs_1/cavs-bag-bridge.
- Implementation/make_slim_bag.sh: Dataset/autonomy_demo_slim = dashboard topics + /ouster/imu + /dlio/odom_node/odom, zstd. 18 GB → 19 MB, message counts identical (saturated camera frames compress to almost nothing). Not in git.
- Repo stays public (decided 9 Nov 2026). Bags only on the team drive, never in the repo or a Release. ghcr.io package to be set public after the first build.
- 9 Nov 2026: Implementation/Frontend_Data_Guide_v1.md for the team (start the data, connect, topics per module, field reference, gaps). Browser helper client/cavs-client.js + client/example.html. Bridge now sends connect-time history (latest event-topic messages + last 200 /rosout lines, then history_end) and a playback restart notice when the bag loops.
- 9 Nov 2026: slim bag Dataset/autonomy_demo_slim committed to the public repo (user's decision; full bag stays ignored). Teammates get it with git pull; no team-drive step.

## 10 Nov 2026 — shared dashboard app + Home page
- Implementation/dashboard/: plain HTML/JS app (no build). Shell = header (logo from the .fig, safety filter / Nav2 / drive bridge / e-stop, bag clock in CDT), bottom nav with alert summary, hash router. Home page built from Home_Sketch_v4 / Figma Dashboard-V2 with live data: drive status, camera (CAM 2 default), navigation/costmap, systems health, LiDAR occupancy grid, event log (shared, clearable).
- Map, Sensors, Logs, Faults, Settings: placeholders showing owner, file and live data for that module's topics.
- Bridge serves dashboard/ and client/ at http://localhost:8765/dashboard/ from the repo folder (mounted as volume cavs-web), so edits show on reload; hello now includes bag name/start/duration from metadata.yaml.
- Differences from the sketch: "Navigating to goal" → "End of plan (x, y)" (goal not recorded); camera label shows size + encoding instead of a clock time (camera stamps use the camera clock); occupancy legend says "Frame odom" instead of "North up" (no heading reference in the bag).
- Checked in WebKit against the live pod: normal driving, after loop restart, during the recorded e-stop.
- 10 Nov 2026 feedback: obstacle grid should span a smaller distance, about a metre from the vehicle. Home occupancy grid now shows the vehicle's recorded footprint + 1 m on every side (square, follows the vehicle; GRID_MARGIN_M in js/pages/home.js). A thin line per 0.2 m cell, bold line every 1 m, 1 m scale bar. Cells still from /local_costmap/voxel_layer unchanged.
- 17 Nov 2026 feedback: vehicle rectangle in the occupancy grid should be smaller. Replaced the full-size footprint (3.4 × 2.1 m, filled black) with a small marker, 24 × 15 px, not to scale, at the footprint centre and pointing along the recorded /mtx/odom heading (VEHICLE_MARKER_PX in js/pages/home.js). View unchanged (footprint + 1 m). Legend says "Vehicle not to scale" because obstacles now look farther from the vehicle than they are.
- 17 Nov 2026 feedback: the legend should show the vehicle marker. The "Vehicle" legend entry now uses the same marker shape (vehicleIcon() in js/pages/home.js) instead of a black square.
- 17 Nov 2026: navigation panel looked zoomed in at start (no plan or driven path yet, so the view was only 10 m and the vehicle covered "START (0, 0)"). View is now at least 30 m wide (NAV_MIN_SPAN_M in js/pages/home.js); the vehicle is drawn first and START / PLAN END on top, with white-outlined labels and a white-filled start triangle.
- 17 Nov 2026 feedback: change the Systems Health icon. Header symbol ⌁ replaced with a heartbeat-line icon (inline SVG; .panel h3 .ttl / .ico in css/app.css, reusable for other panel headers).
- 17 Nov 2026 feedback: occupancy grid should be a top view of the vehicle with the front at the top (marker pointed right because the grid was drawn in frame odom). Grid is now rotated so the vehicle sits at the centre facing up; heading from the footprint long side, pointed the way /mtx/odom faces (vehiclePose() in js/pages/home.js). Checked: footprint axis 176–179°, odom yaw −4–4°, vehicle moving toward −1–11°, so front = direction of travel. Cells unchanged; grid lines tilt as the vehicle turns because cells stay aligned to frame odom. Legend icon now points up.
- 17 Nov 2026 feedback: moving grid lines were distracting. Reference lines (0.2 m thin, 1 m bold) are now fixed to the panel, square and centred on the vehicle; only the recorded occupied cells move and turn as the vehicle drives.
- 17 Nov 2026 feedback: North line on each map, and a blank-image icon when no camera image is available. North badge (top right) on Navigation and Occupancy grid; North is NOT recorded (no GPS/compass/magnetometer in the bag), so it is set by NORTH_ODOM_DEG in js/lib/draw.js (default 90 = odom +y, ROS ENU convention) and labelled "assumed" while NORTH_ASSUMED is true. Camera panel shows a crossed-out picture icon with "No image available" before the first frame, "Waiting for CAM n" after switching, "No image from CAM n" if frames stop (3 frame intervals, at least 3 s).
- 17 Nov 2026: North arrow removed from both maps (North is not recorded in the bag).
- 17 Nov 2026 feedback: panel heading "NAVIGATION / COSTMAP" shortened to "NAVIGATION" (costmap still drawn and in the legend).
- 17 Nov 2026 feedback: the START triangle (always pointing up) read as the vehicle heading when it sat under the vehicle. START is now a small square (no direction), and the vehicle in the Navigation panel has a white chevron pointing the way it faces (same vehiclePose() heading as the occupancy grid).
- 17 Nov 2026 feedback: vehicle icons should match across the dashboard. One marker everywhere: same arrow shape and blue colour (VEHICLE_COLOR, drawVehicle(), vehicleIcon() in js/pages/home.js) on the Navigation map (pointing the way the vehicle faces, replaces the true-size blue footprint), the Occupancy grid (front up) and both legends ("vehicle" added to the Navigation legend). Marker is not to scale on either map.
- 17 Nov 2026 feedback: too much text beside the occupancy grid. Removed the View / Front at top / Cell / Bold lines lines; legend is now Occupied, Free, Vehicle (not to scale). The 1 m scale bar stays on the grid.
- 17 Nov 2026: new bag Dataset/HCI-bag-v2 (hopefully_fixed_0, recorded 16 Nov 2026, 85 s, 88 topics, 22.6 GB; issue status in HCI_bag_issue_status.pdf). Renamed hopefully_fixed_0-001.mcap to hopefully_fixed_0.mcap to match metadata.yaml. Custom message types identical to autonomy_demo_0 (same type hashes), so the image plays it unchanged. Local pod switched to it (BAG_DIR=../Dataset/HCI-bag-v2): real time (odom ~100 Hz, cam ~18.5 Hz), 96 kB/s to the browser. Cameras show the scene; all 15 /diagnostics statuses arrive; recorded camera faults now show in the alert summary. /plan is empty in this bag (FollowPath mode), so the Navigation panel shows no planned line yet; waypoints are in the new /mtx/mission/waypoints.
- 17 Nov 2026 feedback: scale the Home panels. Camera panel is now exactly as wide as the image needs at the row height (aspect from the recorded width/height, 4:3 for 2048 × 1536), so there are no grey bars; Navigation takes the rest of row 1 (min 360 px). Occupancy grid panel is as wide as a square grid + a fixed 118 px legend; Event log takes the rest of row 2. Recomputed on window resize (layout() in js/pages/home.js). Checked at 1640 × 1064 and 1440 × 900.
- 17 Nov 2026 feedback: alert summary (bottom right) showed raw log text such as "cam_2: image: incompletes is high!; drops too high!". Now worded for the operator: component name + short problem, worst first, with "(+N more)": e.g. "Camera 0: incomplete frames, dropped frames", "Safety filter holding: no drive command", "System check: collision monitor – no state yet". Rewording only (componentName / problemText / safetyReasons in js/lib/format.js); hovering lists every active alert.
- 17 Nov 2026: occupancy grid view distance is now a setting (Settings page: 1 m default, 2, 5, 10, 15 m), because in HCI-bag-v2 the nearest recorded obstacle is 8.7 m away (median 16 m) and the 1 m view stays empty. Shared settings store js/settings.js (saved per browser in localStorage, synced across tabs); Settings page lists every entry in SETTINGS. Grid lines and scale bar adapt to the zoom (0.2 m lines only when cells are at least 4 px; bold/scale 1, 5 or 10 m).
- 17 Nov 2026: sharing HCI-bag-v2 (22.6 GB, too large for GitHub). The .mcap is shared separately; the repo gets Dataset/HCI-bag-v2/{metadata.yaml, bag_files.txt, README.md, HCI_bag_issue_status.pdf}. bag_files.txt has the exact name, size (22628706760 bytes) and SHA-256; start-windows.ps1 and pod.sh check name and size before starting (wrong name, unfinished download), use HCI-bag-v2 when it is complete and fall back to autonomy_demo_slim when it is not downloaded.
- 19 Nov 2026: made it runnable on a Linux server (CAVS server). Dashboard finds the bridge by asking its own server for <prefix>/stats, so it works directly on :8765, behind a web server at a sub-path with wss:// under https (tested with nginx at /cavs/), and from Live Server (falls back to localhost:8765). pod.sh: SELinux z labels on Linux when enforcing, --restart=always, IMAGE override to use the GHCR image. docker-compose.yml for Docker (needs ipc: "service:bridge": tested, 0 topics without a shared IPC namespace, 20 with). Guide: Implementation/Server_Setup_v1.md.
- 19 Nov 2026: the CAVS server is not an option. Dr Hudson: it runs only on the MTX's local network with no outside connections, so the team and reviewers could not reach it. The team keeps running the pod on their own laptops. Server_Setup_v1.md stays for any other Linux machine on the campus network (lab PC, department VM) if one comes up.
- 20 Nov 2026: pod.sh reads an optional Implementation/pod.env (BAG_DIR, IMAGE, PORT, RATE; template pod.env.example, pod.env gitignored), so a machine such as the MTX can be set to its own bag folder and the loaded image once. A value on the command line still wins. Tested: file values used, command-line BAG_DIR overrides, no file keeps the old defaults.
- 20 Nov 2026: MTX guide in Implementation/MTX_Setup/: MTX_Setup_v1.md (steps) and MTX_Setup_v1.html (same steps, colour-coded by place with two diagrams; works offline, fonts fall back to system fonts). Not yet tried on the MTX.
- 23 Nov 2026 (field finding, MTX): dashboard shown on a Raspberry Pi screen, 1024 × 768 (4:3, mouse, not touch), in Firefox. Home needs 67% zoom to fit: the fixed 330 px left column + camera min 420 px + Navigation min 360 px already exceed 1024 px. At 67% it lays out like ~1530 × 1150 (close to the 1640 × 1064 design size) but text is small. Workaround on site: Firefox site zoom 67% (remembered for localhost:8765) + F11. Open question for the team/advisor: is the in-vehicle 1024 × 768 screen a target display? If yes: small-screen layout for ≤1024 px (operator essentials first: alerts, e-stop/mode, camera, navigation; grid and event log second), Home first, then Map and Logs. Checkpoint 2 material.
- 24 Nov 2026: E-STOP button in the header, next to the E-STOP status (js/estop.js). Shown disabled ("not connected", hover: use the vehicle's own e-stop) because the dashboard is read-only and the MTX's software e-stop interface is not known yet. Asked Dr Hudson how software requests an e-stop on the MTX and whether the dashboard may send it. Rules for when it is connected: one click with no confirmation, status shows Latched only when the vehicle reports it, no reset from the dashboard.
- 24 Nov 2026: Navigation panel: dashed distance rings around the vehicle every 10 m (every 50 m when 10 m rings would be closer than 14 px on screen), under the plan and path, each labelled ("10 m", "20 m") where the label fits inside the panel; legend entry "distance from vehicle". Centred on the vehicle position from the recorded footprint (no rings until it arrives). Tried spacing that follows the zoom (5 / 10 / 25 / 50 m); kept the fixed 10 m, which looked better. Same rings on the Map page (Nathan's map.js, under the paths, zones and pins, legend entry added); the drawing is one shared function, distanceRings in js/lib/draw.js, so both pages stay the same.

- 25 Nov 2026: "System time format" (12 / 24 HR, Settings) had no effect outside the Settings page: the header clock and event log times used a fixed 24-hour format in js/lib/format.js, and the Logs page had its own fixed 12-hour one. clock() in format.js now follows the setting, and Logs (run start, log line times) uses clock() too, so every page follows it. Home event log time column widened (76 to 92 px) to fit "4:19:35 PM". There is no time zone setting; times stay in America/Chicago (where the bags were recorded).
- 25 Nov 2026: Settings page cut off its rows (Occupancy grid view clipped; System time format and Date and time hidden): the panels kept .panel's min-height: 0 and overflow: hidden, so the grid squeezed them to the page height instead of scrolling. Fixed in Brody's pages/settings.js (.st > .panel gets min-height: auto, overflow: visible); the page now scrolls. Grid resolution also shown rounded (0.2, was the float32 0.20000000298023224).
- 25 Nov 2026: "Default camera" setting (CAM 0 / 1 / 2, default CAM 2 per C-013) on the Settings page. The bridge starts every connection on CAM 2, so app.js asks for the chosen camera on each (re)connect and switches at once when the setting changes. The CAM buttons on Home still switch it for the moment. Saved in this browser only, like the other settings.
- 25 Nov 2026: Settings section grouped under small headings: Time (format, with the bag date and time shown beside the 12 / 24 HR choice instead of a separate row; uses the same clock() and dateLabel() as the header, so the zone reads CST/CDT correctly) first, then Camera (frame rate, default camera), Occupancy grid (resolution, view), IMU (refresh rate). A setting is placed by its group field in js/settings.js; one without a group shows under "Other".
- 25 Nov 2026: Settings: only things you can change look like controls. Unselected choice circles are white (were grey, which read as disabled); read-only recorded values (camera frame rate, grid resolution, IMU rate, bag time) are plain text with the unit right after the value, no grey box.
- 25 Nov 2026: Camera frame rate is now an editable setting (0.2 to 10 FPS, default 2, C-011) instead of a read-only value. Like the default camera, app.js sends it to the bridge on each (re)connect and when it changes; the bridge already supports a rate per browser. Checked: setting 5 FPS gives camera_hz 5 back from the bridge.
- 25 Nov 2026: "Occupancy grid resolution" is now editable (team request): Recorded (default) / 0.4 / 0.6 / 1 m, the cell size drawn on the Home occupancy grid; the recorded size (0.2 m) is shown under the choices. Display only: coarsenGrid in js/lib/draw.js merges each block of recorded cells into one drawn cell holding the highest recorded value in it (occupied if any cell is occupied, unknown only if all are unknown), so nothing is averaged and obstacles are never hidden. Note against C-021 (recorded values only): the drawn cells are a grouping of recorded cells, not new values.
- 25 Nov 2026: Landscape layout for the MTX screen (1024 x 768 at 67 % in Firefox, about 1530 x 1146 px). Settings: from 1200 px wide each box is two columns with rows stacked (label, help, control): Time + Camera | Occupancy grid + IMU, and the four fault thresholds as two pairs, so Settings and Fault Thresholds fit with no scrolling (Brody's side-by-side-panels rule from 1700 px removed). Header below 1600 px: smaller gaps, banner and title, labels kept on one line (SAFETY FILTER, E-STOP button were wrapping). Checked Settings and Home at 1528 x 1146.
- 25 Nov 2026: Settings number fields (camera frame rate, fault thresholds) made compact: 130 px wide, sized for up to 5 digits, unit right after the box (were stretched to fill the column).
- 25 Nov 2026: IMU refresh rate row removed from Settings (team decision; the bridge does not send an IMU topic). Number fields centre their values.
- 25 Nov 2026: Header and bottom menu now frame the page so they read apart from the white panels: edge to edge (no card border or rounded corners), tinted grey-blue (--bar #dde3ea), a 4 px MSU maroon line toward the content (--brand #5d1725, matches the banner), and the active page in the menu filled maroon (was light blue). Light theme kept (C-014). Compared against maroon-lines-only, tint-only and dark bars in side-by-side screenshots; chose tint + maroon lines. Checked Home, Map, Logs, Settings at the MTX size.
- 25 Nov 2026: Settings "Reset to defaults" looked like plain text when disabled (45 % opacity). Now always an outlined white button with a reset icon: blue when a setting differs from its default, grey outline when not, with a tooltip saying why it is off ("Nothing to reset: every setting is at its default").
- 25 Nov 2026: Bottom menu icons were Unicode symbols (⌂ ▱ ◎ ▤ ⚠ ⚙); the Map one rendered as a skewed box. Replaced all six with drawn line icons in one style (house, folded map, sensor rings, list, warning triangle, gear), inline SVG in index.html, colour follows the text (white on the active maroon tab).
- 25 Nov 2026: Default camera changed to CAM 1 (team choice; departs from C-013 "default to camera 2", tell the client). Dashboard setting default only: the bridge still starts each connection on CAM 2 (bridge/topics.py DEFAULT_CAMERA) and the dashboard asks for CAM 1 on connect, so no image rebuild is needed for the MTX. Home now starts on the setting (label and button) before the bridge answers. A browser that already saved a different default keeps it.
- 25 Nov 2026: Settings help text no longer shows internal references ("client feedback, 10 Nov 2026", C-011, C-013, "team choice"); they are kept as code comments in js/settings.js.
- 1 Dec 2026: Bridge sends a `topic_rates` message once a second for Caleb's Sensors table (Checkpoint 2 sketch): per topic `hz`, `last_msg_s`, `stamp_delay_s`, measured in bag time (player now runs with `--clock`). Calculated values, so an exception to C-021 that still needs the client's OK. `/ouster/points`, `/ouster/imu`, `/dlio/odom_node/odom` are replayed and counted only (raw subscription, reliable as recorded; best effort dropped most 6.3 MB LiDAR scans and showed 2-3 Hz instead of 10). Cameras are measured only while viewed (`not_subscribed`). Checked against the bag: odom/imu ~100 Hz, cameras ~19, points 9.99, costmap 1.67, diagnostics ~6. Cost: player 13 % -> 24 % of a core, bridge unchanged (~45 %). Client: `cavs.onTopicRates()`. Slim bag script leaves `/ouster/points` out (about 5 GB per run).
- 1 Dec 2026: Frontend_Data_Guide_v2.md for HCI-bag-v2 (v1 to Implementation/_Archive/; links updated). Changes from the old bag: 85 s run on 16 Nov 2026 16:19 CST; no /plan, /mtx/estop or collision monitor messages; real camera images with normal-date stamps; grids 250x250 (local) and 280x280 (global); recorded rates (diagnostics 6 Hz, footprint 5 Hz, path 9 Hz, zones 13 Hz); real faults (camera image diagnostics WARN/ERROR, safety filter no_cmd about a third of the run, 19 WARN rosout lines). Caleb's sensors.js comment still names v1 (his branch).
- 1 Dec 2026: Dataset/HCI-bag-v2_slim (236 MB, 3 files of 91/90/44 MB) via new slim_bag.py. The new camera images only compress to ~60 %, so all frames would be ~9 GB; cameras thinned to 0.5 fps (42 frames each), /ouster/points left out, every other topic keeps all its messages (checked against metadata). pod.sh and start-windows.ps1 now fall back to it instead of autonomy_demo_slim. Played in the pod: topic rates match the full bag except cameras (0.48 Hz) and /ouster/points (none).
- 1 Dec 2026: Dataset/autonomy_demo_slim removed from the repo (user's decision): HCI-bag-v2_slim replaces it. MTX and server setup docs now name HCI-bag-v2_slim. The old slim bag is still in git history.
- 1 Dec 2026: Implementation/User_Guide_v1.md, the final user guide (install on Windows, macOS, MTX, server; header, bottom menu and every page explained; settings; troubleshooting), with 11 screenshots in Implementation/User_Guide_img/ taken at the MTX size (1528 x 1146) from main on HCI-bag-v2. Covers only what is on main: Sensors and Faults shown as placeholders. Probe page no longer shows an 'undefined' row for non-topic messages (history_end, playback, topic_rates).
- 2 Dec 2026: Implementation/User_Guide_v1.pdf (17 pages, Letter) built from User_Guide_v1.md with make_user_guide_pdf_v1.py + headless Chrome: main sections start on a new page, links to repo files point to GitHub. Lists in the .md now have a blank line before them (also needed by other Markdown tools).
- 2 Dec 2026: User guide section 1 'How it works' now uses a drawn diagram (User_Guide_img/00_how_it_works.svg: recorded run -> cavs-player -> cavs-bridge -> dashboard in browsers, inside the Podman pod, one way only) instead of the text schematic, plus three numbered steps. PDF rebuilt (17 pages).
- 2 Dec 2026: Implementation/User_Guide_v2.md + User_Guide_v2.pdf (20 pages); v1 .md and .pdf moved to Implementation/_Archive/, README links to v2. Changes: section 7 now describes the finished Sensors page (camera / occupancy grid, topic rates with the amber/red key, sensor health) and Faults page (active faults, fault history, Clear needs two presses); the bottom alert opens Faults when clicked; Logs explains the node buttons (rosbag2_recorder lists recorded topics, cam_0–2 report frame rates every 5 s, all other nodes = the vehicle's software) and that only "all other nodes" is on by default; Settings grid rows now say Home and Sensors; Good to know adds the /ouster/points timestamp delay (~230 ms) and what the small copy of the recording shows on Sensors/Faults. New screenshots at 1528 x 1146 from HCI-bag-v2: 03_bottom_v2, 07_logs_detail_v2, 08_sensors_v2, 08b_sensors_grid, 09_faults, 10_settings_v2 (taken in real time through Chrome's DevTools port; --timeout screenshots stop page timers, so the clock, grid and camera stayed blank). make_user_guide_pdf_v1.py keeps an h3 with its first paragraph so a heading is not left at the bottom of a page.
- 2 Dec 2026: User guide PDF had mostly blank pages: every main section started on a new page, so a section running a few lines over left the rest of its page empty (page 2 had one line). make_user_guide_pdf_v1.py now lets sections run on and keeps h2 and h3 headings with their first paragraph. User_Guide_v2.pdf rebuilt: 21 -> 18 pages.
- 2 Dec 2026: Header E-STOP button sat almost on the E-STOP status text (margin-left: -14px; about 4 px apart at 1528 px). Negative margin removed, so it gets the same gap as the other header items. The title can now shrink (ellipsis) instead of pushing items together, and below 1400 px the header is tighter (gap 14 px, banner 42 px, title 22 px) so the full title still fits at 1280 px. Checked at 1280, 1528 and 1920 px.
- 2 Dec 2026: User guide screenshots that show the header retaken after the E-STOP spacing fix (01_home, 02_header, 04_map, 05_map_logs, 06_logs_runs, 07_logs_detail_v2, 08_sensors_v2, 08b_sensors_grid, 09_faults, 10_settings_v2; same names, 1528 x 1146). Map shots picked later in the loop so the driven path shows. User_Guide_v2.pdf rebuilt (18 pages).
- 2 Dec 2026: User guide Contents moved to the start, right under the title block (was after the intro). In the PDF it is a three-column box, the Home picture on page 1 is capped at 112 mm so it still fits, and bold-only lines ("What it does not do", "Left side", "Map area") stay with the text after them. User_Guide_v2.pdf rebuilt (17 pages).
- 2 Dec 2026: User guide PDF has page numbers ("Page 2 of 17", bottom centre, grey) from an @page bottom-center box in make_user_guide_pdf_v1.py; needs Chrome 131 or newer to print them. Page breaks unchanged (17 pages).
- 2 Dec 2026: 'How it works' diagram (User_Guide_img/00_how_it_works.svg): the Dashboard box now holds a small screenshot of the Home page (embedded as a JPEG inside the SVG, since an SVG shown as an image cannot load other files), with the address in the browser bar; the 'One way only' note spans the whole figure and is centred. PDF rebuilt (17 pages).
- 2 Dec 2026: Old user guide deleted (user's decision): _Archive/User_Guide_v1.md and .pdf, and the images only v1 used (03_bottom, 07_logs_detail, 08_sensors, 10_settings). They were never committed. User_Guide_v2 is the only version.
- 2 Dec 2026: User guide moved into its own folder, Implementation/User_Guide/ (User_Guide_v2.md, User_Guide_v2.pdf, User_Guide_img/). Links fixed: the guide's links to the Dataset, MTX_Setup and Server_Setup, the README link, and make_user_guide_pdf_v1.py (paths, rel_dir for the GitHub links). PDF rebuilt (17 pages).
- 2 Dec 2026: User guide files renamed without version numbers: Implementation/User_Guide/User_Guide.md and User_Guide.pdf; images 03_bottom, 07_logs_detail, 08_sensors, 10_settings (dropped _v2); build script make_user_guide_pdf.py (was _v1). README and the script updated. PDF rebuilt, unchanged (17 pages).
- 4 Dec 2026: MTX deployment guide v2 (Implementation/MTX_Setup/MTX_Setup_v2.md + .html; v1 to Implementation/_Archive/; README and user guide links updated, User_Guide.pdf rebuilt, 17 pages). For the MTX run the week of 7 Dec. New: safety section (pod is isolated: own network, ROS domain 42, discovery limited to the pod, only dashboard topics replayed; E-STOP greyed out), offline Podman install from podman-ubuntu24-amd64 (step 4), update path for an MTX set up before (keeps pod.env), image date check after podman load, Firefox 67 % + F11 on the 1024 x 768 screen, "is it the new version" check (Sensors topic rates, Faults page), USB folder made with git archive. MTX_transfer/ rebuilt from main: images pulled 4 Dec (amd64 + arm64), Implementation from git archive, guide copied; the 20 Nov copies moved to MTX_transfer/_Archive_20nov/ (the 20 Nov image has no topic_rates, so Sensors rates and rate faults would stay empty).
- 4 Dec 2026: MTX guide v2: files go over on a hard disk, not a USB drive (team's choice), and the "get the latest files" step is gone; the guide starts from the ready-made MTX_transfer/ (both image tars, Implementation, Podman packages, the guide). Steps renumbered 1-7; hard disk path written /media/<disk> (usually /media/<user>/<disk name>). User guide 2.4 summary matches; PDF rebuilt (17 pages). To remake MTX_transfer after a change on main: podman pull --platform linux/amd64 and linux/arm64 + podman save, and git archive HEAD:Implementation --prefix=Implementation/ | tar -x.
