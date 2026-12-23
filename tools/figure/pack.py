"""Turn rendered frames into the app's loops: pack.py FRAMES [name ...]

FRAMES holds one folder per shot from shoot.py. Labels the frames, writes the loop, its still and its effort curves to
static/training/demos and demos.js.
"""
import hashlib
import json
import os
import re
import subprocess
import sys

import numpy as np
from PIL import Image

HERE = os.path.dirname(os.path.abspath(__file__))
sys.path.insert(0, HERE)
from label import level_of  # noqa: E402
from shots import SHOTS  # noqa: E402

STATIC = os.path.join(HERE, "..", "..", "static", "training")
POINTS = 48


def effort(Q):
    """Each labelled muscle's curve over the loop, 0 to 100, and where the phases of the move begin."""
    order = Q.order()
    at = np.linspace(0, len(order) - 1, POINTS).round().astype(int)
    rows = []
    for text, _, what, _, _, kind in Q.labels:
        if isinstance(what, str):
            rows.append([text, kind, [round(100 * float(level_of(Q.effort(order[n][0] / Q.fps, order[n][1]), what))) for n in at]])
    back = next((n for n, (_, b) in enumerate(order) if b), None)
    phases = [[name, round((back if t is None else next(n for n, (i, _) in enumerate(order) if i / Q.fps >= t)) / len(order), 3)] for name, t in Q.phases]
    return {"phases": phases, "rows": rows}


if __name__ == "__main__":
    frames, only = sys.argv[1], sys.argv[2:]
    out = os.path.join(STATIC, "demos")
    path = os.path.join(STATIC, "demos.js")
    s = open(path, encoding="utf-8").read()
    versions = json.loads(re.search(r"/\*versions\*/(.*?)/\*end\*/", s, re.S)[1])
    for name, Q in SHOTS.items():
        folder = os.path.join(frames, name)
        if only and name not in only or not os.path.isdir(folder):
            continue
        subprocess.run([sys.executable, os.path.join(HERE, "label.py"), name, folder, f"{out}/{name}.mp4"], check=True)
        still, box = Q.thumb()
        with open(f"{folder}/same.json") as f:
            still = json.load(f)[still]
        Image.open(f"{folder}/{still}.jpg").crop(box).resize((240, 240), Image.LANCZOS).save(f"{out}/{name}.webp", quality=80, method=6)
        data = b"".join(open(f"{out}/{name}.{x}", "rb").read() for x in ("mp4", "webp"))
        versions[name] = {"v": hashlib.sha1(data).hexdigest()[:8], "w": Q.size[0], "h": Q.size[1], "effort": effort(Q)}
    text = json.dumps(versions, separators=(",", ":"))
    s = re.sub(r"/\*versions\*/.*?/\*end\*/", lambda _: f"/*versions*/{text}/*end*/", s, flags=re.S)
    open(path, "w", encoding="utf-8").write(s)
    print(len(versions), "loops", sum(os.path.getsize(f"{out}/{f}") for f in os.listdir(out)) // 1000, "KB")
