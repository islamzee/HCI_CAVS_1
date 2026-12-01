#!/bin/bash
# Make a small copy of a bag for the team (see slim_bag.py): dashboard topics only, zstd-compressed,
# split into files under 100 MB. /ouster/points is left out, so its topic-rate row stays empty.
# CAM_FPS thins the camera images (default 0.5 per camera; 0 keeps every frame, fine for the old
# autonomy_demo bag, whose white frames compress to almost nothing).
# Usage (macOS/Linux, or Windows inside WSL/Git Bash):
#   ./make_slim_bag.sh ../Dataset/HCI-bag-v2 ../Dataset/HCI-bag-v2_slim
#   CAM_FPS=0 ./make_slim_bag.sh <bag folder> <output folder>    (keep every camera frame)
set -euo pipefail
HERE="$(cd "$(dirname "$0")" && pwd)"
IN="$(cd "$1" && pwd)"; OUT_PARENT="$(cd "$(dirname "$2")" && pwd)"; OUT_NAME="$(basename "$2")"
IMAGE="${IMAGE:-ghcr.io/islamzee/hci_cavs_1/cavs-bag-bridge:latest}"
CAM_FPS="${CAM_FPS:-0.5}"
[ -e "$OUT_PARENT/$OUT_NAME" ] && { echo "$OUT_PARENT/$OUT_NAME exists"; exit 1; }
podman run --rm -v "$IN:/in:ro" -v "$OUT_PARENT:/out" -v "$HERE/slim_bag.py:/slim_bag.py:ro" "$IMAGE" \
  python3 /slim_bag.py /in "/out/$OUT_NAME" "$CAM_FPS"
du -sh "$OUT_PARENT/$OUT_NAME"; ls -lh "$OUT_PARENT/$OUT_NAME"
