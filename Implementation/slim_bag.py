"""Copy a bag with only the dashboard topics, zstd-compressed, split into files under GitHub's 100 MB limit.
Author: Zeenat Islam
Run inside the image by make_slim_bag.sh: python3 slim_bag.py IN_DIR OUT_DIR CAM_FPS

Message contents are unchanged. Every topic keeps every message, except:
  - /ouster/points is left out (6.3 MB per scan);
  - camera images are thinned to CAM_FPS per camera (0 keeps every frame). Newer bags have real camera
    images that don't compress, so all frames would be several GB. On a thinned bag the camera views
    update less often and the measured camera rates in topic_rates show CAM_FPS, not the recorded ~19 Hz.
"""
import sys
import rosbag2_py

sys.path.insert(0, "/bridge")
from topics import PLAYER_TOPICS, CAMERAS  # noqa: E402

IN, OUT, CAM_FPS = sys.argv[1], sys.argv[2], float(sys.argv[3])
KEEP = [t for t in PLAYER_TOPICS if t != "/ouster/points"]
SPLIT_BYTES = 90 * 1024 * 1024

reader = rosbag2_py.SequentialReader()
reader.open(rosbag2_py.StorageOptions(uri=IN, storage_id="mcap"), rosbag2_py.ConverterOptions("cdr", "cdr"))
reader.set_filter(rosbag2_py.StorageFilter(topics=KEEP))

writer = rosbag2_py.SequentialWriter()
writer.open(rosbag2_py.StorageOptions(uri=OUT, storage_id="mcap", storage_preset_profile="zstd_small",
                                      max_bagfile_size=SPLIT_BYTES),
            rosbag2_py.ConverterOptions("cdr", "cdr"))
for meta in reader.get_all_topics_and_types():     # keeps the recorded type and QoS of each topic
    if meta.name in KEEP:
        writer.create_topic(meta)

gap_ns = int(1e9 / CAM_FPS) if CAM_FPS > 0 else 0
last_cam = {}
kept = dropped = 0
while reader.has_next():
    topic, data, t = reader.read_next()
    if topic in CAMERAS and gap_ns:
        if t - last_cam.get(topic, -gap_ns) < gap_ns:
            dropped += 1
            continue
        last_cam[topic] = t
    writer.write(topic, data, t)
    kept += 1
del writer
print(f"kept {kept} messages, dropped {dropped} camera frames (cameras at {CAM_FPS or 'all'} fps)")
