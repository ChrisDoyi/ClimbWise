"""Turn a clip of a real climber into a loop that moves in step with the muscle view: footage.py NAME SOURCE OUT.mp4

The clip is cropped, its caption boxes are painted out with the empty background, and it is slowed or sped up so that
the climber is always as high as the figure. Needs a still camera.
"""
import os
import subprocess
import sys

import numpy as np

sys.path.insert(0, os.path.dirname(os.path.abspath(__file__)))
from shots import SHOTS  # noqa: E402

# source, licence and what to cut: see CLIPS in static/training/demos.js for the credit shown in the app
CLIPS = {
    # frames of the repetition: hanging, top, hanging again; box = caption to paint over; bg = a frame without it
    "pullup": {"rep": (102, 142, 178), "crop": (200, 0, 540, 720), "box": (676, 432), "bg": 6, "shirt": lambda p: (p[..., 2] > 110) & (p[..., 0] < 60)},
    # a hang loading up, played back the same way: seconds in the move against seconds in the clip
    "halfcrimp": {"times": ((0, 12.0), (.6, 12.4), (1.9, 13.8), (3, 14.9)), "crop": (545, 320, 840, 1120)},
}
SIZE = 450, 600


def run(args, data=None):
    return subprocess.run(["ffmpeg", "-v", "error", *args], input=data, capture_output=True, check=True).stdout


def by_time(c, Q, source):
    a, b = c["times"][0][1], c["times"][-1][1]
    x, y, w, h = c["crop"]
    v = np.frombuffer(run(["-ss", str(a), "-t", str(b - a + .1), "-i", source, "-vf", f"crop={w}:{h}:{x}:{y},scale={SIZE[0]}:{SIZE[1]}:flags=lanczos,minterpolate=fps=50:mi_mode=blend",
                           "-f", "rawvideo", "-pix_fmt", "rgb24", "-"]), np.uint8).reshape(-1, SIZE[1], SIZE[0], 3)
    t = np.interp([i / Q.fps for i, _ in Q.order()], *zip(*c["times"]))
    return v[np.clip(np.rint((t - a) * 50).astype(int), 0, len(v) - 1)]


def by_height(c, Q, source):
    size = subprocess.run(["ffprobe", "-v", "error", "-select_streams", "v", "-show_entries", "stream=width,height", "-of", "csv=p=0", source], capture_output=True, text=True, check=True).stdout
    W, H = map(int, size.strip().strip(",").split(",")[:2])
    v = np.frombuffer(run(["-i", source, "-f", "rawvideo", "-pix_fmt", "rgb24", "-"]), np.uint8).reshape(-1, H, W, 3).copy()
    x, y = c["box"]
    v[:, y:, x:] = v[c["bg"], y:, x:]
    a, top, b = c["rep"]
    x, y, w, h = c["crop"]
    v = v[a:b + 1, y:y + h, x:x + w]
    n = 4                                                             # in-between frames, for smooth slow motion
    v = np.frombuffer(run(["-f", "rawvideo", "-pix_fmt", "rgb24", "-s", f"{w}x{h}", "-r", "30", "-i", "-", "-vf", f"minterpolate=fps={30 * n}:mi_mode=mci:mc_mode=aobmc:vsbmc=1",
                           "-f", "rawvideo", "-pix_fmt", "rgb24", "-"], v.tobytes()), np.uint8).reshape(-1, h, w, 3)
    high = np.array([np.flatnonzero(c["shirt"](f).sum(1) > 12)[0] for f in v], float)       # where the shirt starts
    high = np.convolve(np.pad(high, 6, mode="edge"), np.ones(13) / 13, "valid")
    turn = int(np.argmin(high))
    up = np.maximum.accumulate((high[0] - high[:turn + 1]) / (high[0] - high[turn]))
    down = np.minimum.accumulate((high[-1] - high[turn:]) / (high[-1] - high[turn]))
    frames = []
    for i, back in Q.order():
        p = Q.progress(i / Q.fps)
        frames.append(v[turn + int(np.argmin(abs(down - p)))] if back else v[int(np.argmin(abs(up - p)))])
    return np.stack(frames)


if __name__ == "__main__":
    name, source, out = sys.argv[1:]
    c, Q = CLIPS[name], SHOTS[name]
    frames = (by_time if "times" in c else by_height)(c, Q, source)
    h, w = frames.shape[1:3]
    run(["-y", "-f", "rawvideo", "-pix_fmt", "rgb24", "-s", f"{w}x{h}", "-r", str(Q.fps), "-i", "-", "-vf", f"scale={SIZE[0]}:{SIZE[1]},format=yuv420p", "-c:v", "libx264", "-profile:v", "high",
         "-crf", "25", "-preset", "slow", "-movflags", "+faststart", "-an", out], np.ascontiguousarray(frames).tobytes())
    print(out, os.path.getsize(out) // 1000, "KB", len(frames), "frames")
