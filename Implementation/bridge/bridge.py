"""CAVS-1 websocket bridge: ROS 2 topics (replayed bag) -> JSON over a websocket for the browser dashboard.
Author: Zeenat Islam

  ws://<host>:8765/      websocket (JSON messages, see README.md)
  http://<host>:8765/    probe page for checking the stream

ROS spins in a background thread and stores the latest messages; an asyncio loop sends them to
each connected browser at the rates set in topics.py. Each client has its own camera choice and
camera rate (C-011, C-013).
"""
import asyncio, base64, io, json, mimetypes, os, statistics, struct, threading, time
from collections import deque
from http import HTTPStatus

import numpy as np
import rclpy
from rclpy.node import Node
from rclpy.qos import QoSProfile, ReliabilityPolicy, DurabilityPolicy, HistoryPolicy
from rosgraph_msgs.msg import Clock
from sensor_msgs.msg import Image as ImageMsg
from PIL import Image
import websockets

from topics import (TOPICS, CAMERAS, DEFAULT_CAMERA, CAMERA_HZ, CAMERA_WIDTH, COUNT_ONLY, RATES_HZ,
                    RATES_WINDOW_S, stamp)

PORT = int(os.environ.get("BRIDGE_PORT", 8765))
TICK = 0.05                                     # s between send passes per client
ROSOUT_HISTORY = 200                            # /rosout lines sent to a browser when it connects
LOOP_TOPIC = "/mtx/odom"                        # stamp going backwards on this topic = bag restarted
HERE = os.path.dirname(os.path.abspath(__file__))
WEB_ROOT = os.environ.get("WEB_ROOT", "/web")    # holds dashboard/ and client/ (repo's Implementation folder, mounted)
WEB_DIRS = ("dashboard", "client")              # only these folders are served
BAG_DIR = os.environ.get("BAG_DIR", "/bag")


def bag_info():
    """Name, start and duration of the bag being played, from its metadata.yaml (recorded values)."""
    try:
        import yaml
        m = yaml.safe_load(open(os.path.join(BAG_DIR, "metadata.yaml")))["rosbag2_bagfile_information"]
        files = m.get("relative_file_paths") or [""]
        return {"name": os.path.splitext(os.path.basename(files[0]))[0],
                "start_ns": m["starting_time"]["nanoseconds_since_epoch"],
                "duration_ns": m["duration"]["nanoseconds"],
                "message_count": m["message_count"], "ros_distro": m.get("ros_distro")}
    except Exception as e:  # bag folder not mounted into the bridge
        print("bag metadata not available:", e, flush=True)
        return None


BAG = bag_info()


# ----------------------------------------------------------------------------- encoders
def grid_fields(m):
    """OccupancyGrid -> recorded info + cell values as lossless 8-bit PNG (value 0..100, unknown -1 -> 255).
    Row 0 of the PNG is grid row 0 (origin corner); the browser flips it for display."""
    a = np.frombuffer(bytes(m.data), dtype=np.int8).reshape(m.info.height, m.info.width).view(np.uint8)
    buf = io.BytesIO(); Image.fromarray(a, mode="L").save(buf, format="PNG", optimize=True)
    return {"stamp": stamp(m.header.stamp), "frame_id": m.header.frame_id,
            "width": m.info.width, "height": m.info.height, "resolution": m.info.resolution,
            "origin_x": m.info.origin.position.x, "origin_y": m.info.origin.position.y,
            "png": base64.b64encode(buf.getvalue()).decode()}


def image_fields(m, width=CAMERA_WIDTH):
    """sensor_msgs/Image -> recorded header/size/encoding + downscaled JPEG for display."""
    raw = np.frombuffer(bytes(m.data), dtype=np.uint8)
    enc = m.encoding.lower()
    if enc in ("rgb8", "bgr8"):
        a = raw.reshape(m.height, m.step)[:, :m.width * 3].reshape(m.height, m.width, 3)
        if enc == "bgr8": a = a[:, :, ::-1]
        img = Image.fromarray(a, "RGB")
    elif enc in ("mono16", "16uc1"):
        a = raw.view("<u2").reshape(m.height, m.step // 2)[:, :m.width]
        img = Image.fromarray((a >> 8).astype(np.uint8), "L")
    else:                                       # mono8 and raw bayer patterns shown as grey
        img = Image.fromarray(raw.reshape(m.height, m.step)[:, :m.width], "L")
    img = img.resize((width, round(m.height * width / m.width)), Image.BILINEAR)
    buf = io.BytesIO(); img.save(buf, format="JPEG", quality=70)
    return {"stamp": stamp(m.header.stamp), "frame_id": m.header.frame_id, "width": m.width,
            "height": m.height, "encoding": m.encoding, "jpeg": base64.b64encode(buf.getvalue()).decode()}


# ----------------------------------------------------------------------------- shared store
class Store:
    """Latest message per topic (throttled/grid topics + cameras) and an event log ("all" topics)."""
    def __init__(self):
        self.lock = threading.Lock()
        self.seq = 0
        self.latest = {}          # topic -> [seq, msg, key_seq, cached_json]
        self.events = deque(maxlen=2000)   # (seq, json)
        self.counts = {}          # topic -> messages received from ROS
        self.wanted_cams = {DEFAULT_CAMERA}
        # history for browsers that connect mid-run
        self.last_event = {}      # "all" topic (except /rosout) -> (seq, json) of its latest message
        self.rosout_tail = deque(maxlen=ROSOUT_HISTORY)   # (seq, json)
        self.last_odom_stamp = None

    def put(self, topic, msg):
        spec = TOPICS.get(topic, {})
        if "skip" in spec and spec["skip"](msg):
            return
        RATES.arrive(topic, header_stamp(msg))
        with self.lock:
            self.seq += 1
            self.counts[topic] = self.counts.get(topic, 0) + 1
            if topic == LOOP_TOPIC:
                st = stamp(msg.header.stamp)
                if self.last_odom_stamp is not None and st < self.last_odom_stamp - 1.0:
                    # bag started again (--loop): history from the previous pass is no longer current
                    self.last_event.clear(); self.rosout_tail.clear()
                    self.events.append((self.seq, json.dumps({"type": "playback", "event": "restart"})))
                    self.seq += 1
                self.last_odom_stamp = st
            if spec.get("mode") == "all":
                e = (self.seq, encode(topic, spec["fields"](msg)))
                self.events.append(e)
                if topic == "/rosout": self.rosout_tail.append(e)
                else: self.last_event[topic] = e
                return
            prev = self.latest.get(topic)
            key_seq = prev[2] if prev else self.seq
            if "key" in spec and prev is not None and spec["key"](msg) != spec["key"](prev[1]):
                key_seq = self.seq
            self.latest[topic] = [self.seq, msg, key_seq, None]

    def json_for(self, topic):
        """Encode the latest message once and share it between clients."""
        with self.lock:
            e = self.latest.get(topic)
            if e is None: return None, 0, 0
            seq, msg, key_seq, cached = e
        if cached is None:
            spec = TOPICS.get(topic, {})
            if topic in CAMERAS: data = image_fields(msg)
            elif spec.get("mode") == "grid": data = grid_fields(msg)
            else: data = spec["fields"](msg)
            cached = encode(topic, data)
            with self.lock:
                if self.latest.get(topic, [None])[0] == seq: self.latest[topic][3] = cached
        return cached, seq, key_seq


def encode(topic, data):
    return json.dumps({"type": "msg", "topic": topic, "data": data}, separators=(",", ":"))


STORE = Store()


# ----------------------------------------------------------------------------- topic rates (measured, not recorded)
def header_stamp(msg):
    """Recorded header stamp in seconds, or None (no header, or a sensor's own clock instead of epoch time)."""
    h = getattr(msg, "header", None)
    t = stamp(h.stamp) if h is not None else None
    return t if t is not None and t >= 1e9 else None


def raw_stamp(b):
    """Header stamp read straight from a serialized message (CDR little-endian; std_msgs/Header is the first field)."""
    if len(b) < 12 or b[1] != 1:
        return None
    sec, nsec = struct.unpack_from("<iI", b, 4)
    t = sec + nsec * 1e-9
    return t if t >= 1e9 else None


class Rates:
    """Arrival times per topic, in bag time (/clock from the player; wall time when there is none, e.g. live).
    Gives measured rate, time since the last message and stamp delay (arrival minus header stamp) per topic."""
    def __init__(self):
        self.lock = threading.Lock()
        self.arrivals = {}     # topic -> deque of (arrival bag time, stamp delay or None), last RATES_WINDOW_S only
        self.last = {}         # topic -> arrival bag time of the latest message
        self.clock = None      # (bag time, monotonic time it arrived, bag seconds per wall second)
        self.cached = (0.0, None)

    def _now(self):
        if self.clock is None: return time.time()
        t, mono, speed = self.clock
        return t + (time.monotonic() - mono) * speed

    def on_clock(self, t):
        mono = time.monotonic()
        with self.lock:
            if self.clock is None or t < self.clock[0] - 1.0:      # first /clock, or the bag looped
                self.arrivals.clear(); self.last.clear(); self.clock = (t, mono, 1.0)
                return
            t0, m0, speed = self.clock
            if mono > m0: speed = min(10.0, max(0.0, (t - t0) / (mono - m0)))
            self.clock = (t, mono, speed)

    def arrive(self, topic, header_t):
        with self.lock:
            now = self._now()
            q = self.arrivals.setdefault(topic, deque())
            q.append((now, None if header_t is None else now - header_t))
            self.last[topic] = now
            while q[0][0] < now - RATES_WINDOW_S: q.popleft()

    def forget(self, topic):
        with self.lock: self.arrivals.pop(topic, None); self.last.pop(topic, None)

    def clear(self):
        with self.lock: self.arrivals.clear(); self.last.clear()

    def _entry(self, topic, now):
        if topic not in self.last: return None
        q = self.arrivals.get(topic, deque())
        while q and q[0][0] < now - RATES_WINDOW_S: q.popleft()
        n = len(q)
        if n >= 2:
            span, gap = q[-1][0] - q[0][0], now - q[-1][0]
            # a stopped topic decays towards 0 instead of keeping its old rate until the window empties
            hz = (n - 1) / span if span > 0 and gap <= 2 * span / (n - 1) else (n - 1) / max(now - q[0][0], 1e-6)
        else:
            hz = n / RATES_WINDOW_S
        delays = [d for _, d in q if d is not None]
        return {"hz": round(hz, 2), "last_msg_s": round(max(0.0, now - self.last[topic]), 3),
                "stamp_delay_s": round(statistics.median(delays), 4) if delays else None}

    def json(self, subscribed_cams):
        """topic_rates message, built at most once per period and shared by every browser."""
        mono = time.monotonic()
        with self.lock:
            if self.cached[1] is not None and mono - self.cached[0] < 0.5 / RATES_HZ:
                return self.cached[1]
            now = self._now()
            topics = [t for t in TOPICS if t != "/rosout"] + CAMERAS + list(COUNT_ONLY)
            rates = {t: self._entry(t, now) for t in topics}
            j = json.dumps({"type": "topic_rates", "window_s": RATES_WINDOW_S, "rates": rates,
                            "not_subscribed": [c for c in CAMERAS if c not in subscribed_cams]}, separators=(",", ":"))
            self.cached = (mono, j)
            return j


RATES = Rates()


# ----------------------------------------------------------------------------- ROS side
class BridgeNode(Node):
    def __init__(self):
        super().__init__("cavs_ws_bridge")
        qos = QoSProfile(history=HistoryPolicy.KEEP_LAST, depth=50,
                         reliability=ReliabilityPolicy.RELIABLE, durability=DurabilityPolicy.VOLATILE)
        for topic, spec in TOPICS.items():
            self.create_subscription(spec["type"], topic, lambda m, t=topic: STORE.put(t, m), qos)
        # counted for topic rates only: raw bytes, never decoded (a LiDAR scan is 6.3 MB). Reliable, as recorded:
        # best effort drops most LiDAR scans, which would show a false low rate.
        for topic, typ in COUNT_ONLY.items():
            self.create_subscription(typ, topic, lambda b, t=topic: RATES.arrive(t, raw_stamp(b)), qos, raw=True)
        clock_qos = QoSProfile(history=HistoryPolicy.KEEP_LAST, depth=1,
                               reliability=ReliabilityPolicy.BEST_EFFORT, durability=DurabilityPolicy.VOLATILE)
        self.create_subscription(Clock, "/clock", lambda m: RATES.on_clock(stamp(m.clock)), clock_qos)
        self.cam_subs = {}
        self.create_timer(0.2, self.update_cameras)

    def update_cameras(self):
        """Subscribe only to the cameras someone is viewing (each raw frame is 3.1 MB)."""
        with STORE.lock: wanted = set(STORE.wanted_cams)
        img_qos = QoSProfile(history=HistoryPolicy.KEEP_LAST, depth=1,
                             reliability=ReliabilityPolicy.RELIABLE, durability=DurabilityPolicy.VOLATILE)
        for c in wanted - set(self.cam_subs):
            t = CAMERAS[c]
            self.cam_subs[c] = self.create_subscription(ImageMsg, t, lambda m, t=t: STORE.put(t, m), img_qos)
            self.get_logger().info(f"subscribed {t}")
        for c in set(self.cam_subs) - wanted:
            self.destroy_subscription(self.cam_subs.pop(c))
            RATES.forget(CAMERAS[c])                 # no longer measured, so don't report a stale rate
            self.get_logger().info(f"unsubscribed {CAMERAS[c]}")


def ros_thread():
    rclpy.init()
    node = BridgeNode()
    try:
        rclpy.spin(node)
    finally:
        node.destroy_node(); rclpy.try_shutdown()


# ----------------------------------------------------------------------------- websocket side
CLIENTS = {}   # websocket -> Client


class Client:
    def __init__(self):
        self.camera = DEFAULT_CAMERA
        self.camera_hz = CAMERA_HZ["default"]
        self.sent_seq, self.sent_t = {}, {}
        self.rates_t = 0.0
        with STORE.lock:
            self.ev_seq = STORE.events[-1][0] if STORE.events else 0
            # latest value of each event topic + recent /rosout, in the order they arrived
            self.history = [j for _, j in sorted(list(STORE.last_event.values()) + list(STORE.rosout_tail))]


def update_wanted_cams():
    with STORE.lock:
        STORE.wanted_cams = {c.camera for c in CLIENTS.values()} or {DEFAULT_CAMERA}


async def sender(ws, cl: Client):
    loop = asyncio.get_running_loop()
    while True:
        now = time.monotonic()
        out = []
        with STORE.lock:
            evs = [e for e in STORE.events if e[0] > cl.ev_seq]
        if evs:
            cl.ev_seq = evs[-1][0]; out += [j for _, j in evs]
        topics = [t for t, s in TOPICS.items() if s["mode"] != "all"] + [CAMERAS[cl.camera]]
        for t in topics:
            with STORE.lock:
                e = STORE.latest.get(t)
            if e is None or e[0] <= cl.sent_seq.get(t, 0): continue
            hz = cl.camera_hz if t in CAMERAS else TOPICS[t].get("hz")
            due = hz is None or now - cl.sent_t.get(t, 0) >= 1.0 / hz or e[2] > cl.sent_seq.get(t, 0)
            if not due: continue
            if t in CAMERAS or TOPICS[t]["mode"] == "grid":       # image encoding off the event loop
                j, seq, _ = await loop.run_in_executor(None, STORE.json_for, t)
            else:
                j, seq, _ = STORE.json_for(t)
            if j is None: continue
            cl.sent_seq[t], cl.sent_t[t] = seq, now
            out.append(j)
        if now - cl.rates_t >= 1.0 / RATES_HZ:
            with STORE.lock: cams = {CAMERAS[c] for c in STORE.wanted_cams}
            out.append(RATES.json(cams)); cl.rates_t = now
        for j in out:
            await ws.send(j)
        await asyncio.sleep(TICK)


async def receiver(ws, cl: Client):
    async for raw in ws:
        try:
            m = json.loads(raw)
        except ValueError:
            continue
        if m.get("cmd") == "camera" and m.get("id") in (0, 1, 2):
            cl.camera = m["id"]; update_wanted_cams()
        elif m.get("cmd") == "camera_rate":
            cl.camera_hz = min(CAMERA_HZ["max"], max(CAMERA_HZ["min"], float(m.get("hz", CAMERA_HZ["default"]))))
        await ws.send(json.dumps({"type": "settings", "camera": cl.camera, "camera_hz": cl.camera_hz}))


async def handler(ws, path=None):
    cl = Client(); CLIENTS[ws] = cl; update_wanted_cams()
    await ws.send(json.dumps({"type": "hello", "bag": BAG, "topics": {t: {"mode": s["mode"], "hz": s.get("hz")} for t, s in TOPICS.items()},
                              "cameras": CAMERAS, "camera": cl.camera, "camera_hz": cl.camera_hz, "camera_hz_range": CAMERA_HZ}))
    for j in cl.history:
        await ws.send(j)
    await ws.send(json.dumps({"type": "history_end", "messages": len(cl.history)}))
    tasks = [asyncio.create_task(sender(ws, cl)), asyncio.create_task(receiver(ws, cl))]
    try:
        await asyncio.wait(tasks, return_when=asyncio.FIRST_COMPLETED)
    finally:
        for t in tasks: t.cancel()
        CLIENTS.pop(ws, None); update_wanted_cams()


def process_request(path, headers):
    """Plain HTTP GET (no websocket upgrade) -> dashboard files, probe page or ROS receive counts."""
    if headers.get("Upgrade", "").lower() == "websocket":
        return None
    if path.startswith("/stats"):
        with STORE.lock: body = json.dumps({"received": STORE.counts, "clients": len(CLIENTS)}, indent=1).encode()
        return HTTPStatus.OK, [("Content-Type", "application/json")], body
    rel = path.split("?")[0].lstrip("/")
    if rel.split("/")[0] in WEB_DIRS:
        return static_file(rel)
    body = open(os.path.join(HERE, "probe.html"), "rb").read()
    return HTTPStatus.OK, [("Content-Type", "text/html; charset=utf-8")], body


def static_file(rel):
    """Serve a file from WEB_ROOT/dashboard or WEB_ROOT/client (no caching, so edits show on reload)."""
    if rel.endswith("/") or rel in WEB_DIRS:
        rel = rel.rstrip("/") + "/index.html"
    full = os.path.realpath(os.path.join(WEB_ROOT, rel))
    allowed = [os.path.realpath(os.path.join(WEB_ROOT, d)) + os.sep for d in WEB_DIRS]
    if not any(full.startswith(a) for a in allowed) or not os.path.isfile(full):
        return HTTPStatus.NOT_FOUND, [("Content-Type", "text/plain")], b"not found"
    ctype = mimetypes.guess_type(full)[0] or "application/octet-stream"
    if ctype.startswith("text/") or ctype in ("application/javascript", "text/javascript"):
        ctype += "; charset=utf-8"
    return HTTPStatus.OK, [("Content-Type", ctype), ("Cache-Control", "no-store")], open(full, "rb").read()


async def main():
    threading.Thread(target=ros_thread, daemon=True).start()
    async with websockets.serve(handler, "0.0.0.0", PORT, process_request=process_request,
                                max_size=2 ** 20, compression=None):
        print(f"bridge listening on :{PORT} (websockets {websockets.__version__})", flush=True)
        await asyncio.Future()


if __name__ == "__main__":
    asyncio.run(main())
