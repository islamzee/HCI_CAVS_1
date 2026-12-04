# Running CAVS-1 on the MTX

Author: Zeenat Islam · 4 Dec 2026 (replaces v1, 20 Nov 2026)

The MTX computer has no internet, so everything is brought over on a hard disk. The dashboard then replays a
bag that is already on the MTX. Nothing in the code changes; `pod.env` tells it which bag to use.

**Safe to run on the vehicle's computer.** The dashboard only reads. The replayed bag stays inside its own pod:
separate network, ROS domain 42, discovery limited to the pod. Only the topics the dashboard shows are replayed.
Nothing reaches the vehicle's live ROS topics, and nothing is sent to the vehicle. The header **E-STOP**
button is greyed out on purpose (CAVS will connect it later); always use the vehicle's own e-stop.

## 1. Before you go: check the MTX (ask whoever has access)

- Podman is installed: `podman --version` shows 4 or newer. If not found, Podman is installed from the hard disk (step 3).
- Processor type: `uname -m` prints `x86_64` (Intel/AMD) or `aarch64` (ARM). Decides which image file you load in step 4.

## 2. Copy to the hard disk

Everything is ready-made in `MTX_transfer/` at the top of the repo on Zeenat's laptop (made 4 Dec 2026 from
`main`, not in git). Copy all of it except `_Archive_20nov/`:

- `cavs-image-amd64.tar` (Intel/AMD) and `cavs-image-arm64.tar` (ARM), about 1 GB each. Bring both; step 1
  decides which one you load.
- the `Implementation` folder (`Dataset` is not needed; the bag is already on the MTX)
- `podman-ubuntu24-amd64/`: Podman for Ubuntu 24.04 on Intel/AMD, only used if the MTX has no Podman
- this guide; `MTX_Setup_v2.html` opens without internet

On the MTX the hard disk usually shows up under `/media/<user>/<disk name>`; `ls /media/$USER` shows the name.
Below it is written `/media/<disk>`.

## 3. On the MTX: install Podman (only if missing)

```
cd /media/<disk>/podman-ubuntu24-amd64
sudo apt install ./*.deb
podman --version          # should print 4.9.3
```

These packages are for Ubuntu 24.04 on Intel/AMD only. On anything else, ask whoever manages the MTX.

## 4. On the MTX: load and set up

Set up before (there is a `~/cavs` folder)? Replace it but keep its `pod.env`:

```
cd ~/cavs && ./pod.sh down
cp ~/cavs/pod.env ~/pod.env.saved
rm -rf ~/cavs
cp -r /media/<disk>/Implementation ~/cavs
cp ~/pod.env.saved ~/cavs/pod.env
podman load -i /media/<disk>/cavs-image-amd64.tar     # or cavs-image-arm64.tar on an ARM MTX
cd ~/cavs
```

First time on this MTX:

```
cp -r /media/<disk>/Implementation ~/cavs
podman load -i /media/<disk>/cavs-image-amd64.tar     # or cavs-image-arm64.tar on an ARM MTX
cd ~/cavs
cp pod.env.example pod.env
nano pod.env
```

In `pod.env`, set `BAG_DIR` to the bag folder, then save (Ctrl+O, Enter) and exit (Ctrl+X):

```
BAG_DIR=/full/path/to/their/bag
IMAGE=ghcr.io/islamzee/hci_cavs_1/cavs-bag-bridge:latest
```

`BAG_DIR` is the folder that contains `metadata.yaml` and the `.mcap` file. Use the full path, no spaces around
`=`, no quotes. To find bag folders: `find / -name metadata.yaml 2>/dev/null`

Either way, check that the new image is loaded:

```
podman image inspect --format '{{.Created}}' \
  ghcr.io/islamzee/hci_cavs_1/cavs-bag-bridge:latest
```

It should print `2026-12-04` or later (the ready-made copy). An earlier date means an old image; load the tar again.

## 5. Start it

```
./pod.sh up
```

- It prints `Bag: /full/path/to/their/bag`. If it says `HCI-bag-v2_slim` instead, `pod.env` was not read:
  check the file name (`pod.env`, in the same folder as `pod.sh`) and the format above.
- After about 10 seconds, `./pod.sh topics` should list `/mtx/odom` and other topics, and show a rate.

## 6. Open the dashboard

- On the MTX itself: http://localhost:8765/dashboard/
- From a laptop or tablet on the MTX network: run `hostname -I` on the MTX for its address, then open
  `http://<address>:8765/dashboard/`. If localhost works but this doesn't, the MTX firewall blocks port 8765;
  ask whoever manages the MTX.
- On the vehicle's 1024 × 768 screen: in Firefox press Ctrl + − until the zoom reads 67 % (Firefox remembers it
  for this address), then F11 for full screen.
- Check it's the new version: Sensors shows numbers under Topic Rates, and Faults is a full page with Active
  Faults and Fault History. If Topic Rates stay empty, the old image is loaded (step 4).

## 7. When you're done

```
./pod.sh down
```

Always stop it: it keeps reading the bag, and the MTX is the vehicle's computer. `down` removes the pod
completely, so it can't start again by itself after a reboot.

## If something goes wrong

| What you see | What to do |
|---|---|
| Dashboard says it's waiting for data | `./pod.sh logs player` and `./pod.sh logs bridge` show why |
| `./pod.sh logs bridge` says "exec format error" | Wrong image for the processor: load the other tar (step 4), then `./pod.sh restart` |
| `podman: command not found` | Install Podman from the hard disk (step 3) |
| Sensors' Topic Rates empty, or the pages look like 20 Nov | Old image or old folder: redo step 4 with the files from the hard disk, `./pod.sh restart`, reload the page |
| Home doesn't fit on the vehicle's screen | Firefox zoom 67 % and F11 (step 6) |
| `./pod.sh up` says the pod already exists | `./pod.sh down`, then `./pod.sh up` |
| Some panels empty, others fine | That bag doesn't have those topics; nothing to fix in the setup |

## Other commands

- Another bag for one run: `BAG_DIR=/other/bag ./pod.sh up`
- Slower playback: `RATE=0.5 ./pod.sh up`
- Restart: `./pod.sh restart` · status: `./pod.sh status`
