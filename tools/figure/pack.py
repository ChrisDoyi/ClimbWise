"""Turn rendered frames into the app's loops: pack.py FRAMES [name ...]

FRAMES holds one folder per exercise from render.py. Writes static/training/demos and the versions in demos.js.
"""
import hashlib
import json
import os
import re
import subprocess
import sys

from PIL import Image

sys.path.insert(0, os.path.dirname(os.path.abspath(__file__)))
import catalog  # noqa: E402
from moves import upto  # noqa: E402

STATIC = os.path.join(os.path.dirname(os.path.abspath(__file__)), "..", "..", "static", "training")
LOCK = {"locktop": 52, "lock90": 25, "lock120": 18}               # pull-up frames where the elbows reach that angle
frames, only = sys.argv[1], sys.argv[2:]
out = os.path.join(STATIC, "demos")
os.makedirs(out, exist_ok=True)


def play(name):
    if name in LOCK:
        n = LOCK[name]
        return "pullup", [0] * 5 + upto(0, 8) + upto(8, n)[::2] + [n] * 45 + upto(n, 0), n
    m = catalog.MOVES[name]
    return name, m.play, m.last


for name in [*catalog.MOVES, *LOCK]:
    folder, order, last = play(name)
    folder = os.path.join(frames, folder)
    if (only and name not in only) or not all(os.path.exists(f"{folder}/{i:04d}.jpg") for i in range(last + 1)):
        continue
    turn = 11 if name == "armcircles" else 7 if name == "jog" else 24 if name == "forearmstretch" else last
    still = Image.open(f"{folder}/{turn:04d}.jpg")
    side = min(still.size)
    x, y = (still.width - side) // 2, (still.height - side) // 3
    still.crop((x, y, x + side, y + side)).resize((240, 240), Image.LANCZOS).save(f"{out}/{name}.webp", quality=78, method=6)
    with open(f"{folder}/{name}.txt", "w") as f:
        f.writelines(f"file '{i:04d}.jpg'\nduration 0.05\n" for i in order)
    subprocess.run(["ffmpeg", "-v", "error", "-y", "-f", "concat", "-i", f"{folder}/{name}.txt", "-vf", "fps=20,format=yuv420p",
                    "-c:v", "libx264", "-profile:v", "high", "-crf", "26", "-preset", "veryslow", "-movflags", "+faststart", "-an", f"{out}/{name}.mp4"], check=True)
    print(name, os.path.getsize(f"{out}/{name}.mp4") // 1000, "KB", flush=True)

versions = {}
for f in sorted(os.listdir(out)):
    if f.endswith(".mp4"):
        name = f[:-4]
        data = open(f"{out}/{f}", "rb").read() + open(f"{out}/{name}.webp", "rb").read()
        folder, _, _ = play(name)
        w, h = Image.open(f"{frames}/{folder}/0000.jpg").size if os.path.exists(f"{frames}/{folder}/0000.jpg") else (0, 0)
        versions[name] = {"v": hashlib.sha1(data).hexdigest()[:8], "w": w, "h": h}
path = os.path.join(STATIC, "demos.js")
s = open(path, encoding="utf-8").read()
s = re.sub(r"/\*versions\*/.*?/\*end\*/", lambda _: f"/*versions*/{json.dumps(versions, separators=(',', ':'))}/*end*/", s, flags=re.S)
open(path, "w", encoding="utf-8").write(s)
print(len(versions), "loops", sum(os.path.getsize(f"{out}/{f}") for f in os.listdir(out)) // 1000, "KB")
