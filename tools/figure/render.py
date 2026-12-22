"""Render an exercise loop.

    python -m venv v && v/bin/pip install bpy scipy scikit-image trimesh pillow
    v/bin/pip download --no-deps anny -d w && unzip w/anny*.whl -d anny
    ANNY=anny v/bin/python tools/figure/render.py hang main OUT [--times 0,1.5] [--part 0/2] [--scale 1]
"""
import argparse
import os
import sys

sys.path.insert(0, os.path.dirname(os.path.abspath(__file__)))
import catalog  # noqa: E402
import scene as S  # noqa: E402

a = argparse.ArgumentParser()
a.add_argument("move")
a.add_argument("view")
a.add_argument("out")
a.add_argument("--fps", type=int, default=20)
a.add_argument("--times")
a.add_argument("--part", default="0/1")
a.add_argument("--scale", type=float, default=1)
a.add_argument("--samples", type=int, default=20)
o = a.parse_args()
M = catalog.MOVES[o.move]
pos, at, lens, size = M.views[o.view]
S.scene(*(int(x * o.scale) // 2 * 2 for x in size), o.samples)
m = M(S.Figure(M.shoes))
S.lean(getattr(M, "LEAN", 0))
m.set()
S.camera(pos, at, lens)
os.makedirs(o.out, exist_ok=True)
if o.times:
    jobs = [(f"t{float(t):.2f}", float(t)) for t in o.times.split(",")]
else:
    k, n = map(int, o.part.split("/"))
    jobs = [(f"{i:04d}", i / o.fps) for i in range(M.last + 1) if i % n == k]
for name, t in jobs:
    path = os.path.join(o.out, name + ".jpg")
    if os.path.exists(path) and not o.times:
        continue
    gaps = m.pose(t)
    if max(gaps or [0]) > .003:
        print("LIMB TOO SHORT", name, [round(g, 3) for g in gaps])
    m.f.pose(m.c.p)
    m.after()
    S.shoot(path)
    print("done", name, flush=True)
if not o.times and o.part == "0/1":
    order = os.path.join(o.out, "play.txt")
    with open(order, "w") as f:
        f.writelines(f"file '{i:04d}.jpg'\nduration {1 / o.fps}\n" for i in M.play)
