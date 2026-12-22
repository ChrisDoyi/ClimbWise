"""Render a shot with its muscles lit, and note where each label has to point: shoot.py NAME OUT [--times 0,1.5,1.5d] [--part 0/3]"""
import argparse
import json
import os
import sys

import numpy as np

sys.path.insert(0, os.path.dirname(os.path.abspath(__file__)))
import anatomy as A  # noqa: E402
import bpy  # noqa: E402
import mathutils  # noqa: E402
import scene as S  # noqa: E402
from bpy_extras.object_utils import world_to_camera_view  # noqa: E402
from shots import SHOTS  # noqa: E402

a = argparse.ArgumentParser()
a.add_argument("name")
a.add_argument("out")
a.add_argument("--times")
a.add_argument("--part", default="0/1")
a.add_argument("--samples", type=int, default=10)
a.add_argument("--scale", type=float, default=1)
o = a.parse_args()
Q = SHOTS[o.name]
S.scene(*(int(x * o.scale) // 2 * 2 for x in Q.size), o.samples)
S.lean(0)
f = A.Ecorche(**Q.figure)
for s in Q.ghost:
    f.ghost(s)
q = Q(f)
S.lean(getattr(q.m, "LEAN", 0))
f.work(q.main, q.help, q.stretch)
S.camera((1, 1, 1), (0, 0, 0), 50)                                     # some moves look for one
q.m.pose(q.last / q.fps / 2)
pos, at, lens = q.camera(q.last / q.fps / 2)
A.studio(at, q.floor, np.asarray(pos))
q.props()
cam = S.camera(pos, at, lens)


def pose(t, back=False):
    global cam
    q.m.pose(t)
    q.m.after()
    f.heat(q.effort(t, back))
    f.pose(q.m.c.p)
    bpy.data.objects.remove(cam)
    cam = S.camera(*q.camera(t))
    bpy.context.view_layer.update()


def screen(p):
    x = world_to_camera_view(bpy.context.scene, cam, mathutils.Vector(p))
    return [round(x.x, 4), round(1 - x.y, 4)]


def seen(p, obj):
    """Is this point of `obj` in plain view? Glass does not count."""
    g = bpy.context.evaluated_depsgraph_get()
    start = cam.matrix_world.translation.copy()
    ray = (mathutils.Vector(p) - start).normalized()
    for _ in range(6):
        hit, at, _, _, h, _ = bpy.context.scene.ray_cast(g, start, ray)
        if not hit:
            return False
        if h.name.startswith("glass"):
            start = at + ray * 1e-4
            continue
        return h.name == obj.name and (at - mathutils.Vector(p)).length < .006
    return False


def anchors():
    """For each label the point of its muscle that stays in view and near the middle of what shows."""
    rng, sets = np.random.default_rng(1), []
    for text, small, what, *_ in q.labels:
        tendon = isinstance(what, tuple)
        mine, pts = A.group(what[1] if tendon else what), []
        for k, (ob, _) in f.objects.items():
            if mine(k):
                pale = np.zeros(len(ob.data.polygons), np.float32)
                ob.data.attributes["pale"].data.foreach_get("value", pale)
                ok = np.unique([i for p in ob.data.polygons if (pale[p.index] > .5) == tendon for i in p.vertices])
                if len(ok):
                    pts += [(ob, int(i)) for i in rng.choice(ok, min(160, len(ok)), replace=False)]
        sets.append((pts, np.zeros(len(pts)), np.zeros((len(pts), len(q.keys), 2))))
    for n, k in enumerate(q.keys):
        pose(k * q.last / q.fps)
        for pts, votes, at in sets:
            for i, (ob, v) in enumerate(pts):
                p = ob.data.vertices[v].co
                at[i, n] = screen(p)
                inside = .04 < at[i, n, 0] < .96 and .04 < at[i, n, 1] < .96
                votes[i] += inside and seen(p, ob)
    out = []
    for (text, *_), (pts, votes, at) in zip(q.labels, sets):
        best = np.flatnonzero(votes == votes.max())
        mid = np.median(at[best], 0)
        i = best[np.argmin(np.linalg.norm(at[best] - mid, axis=2).sum(1))]
        print("label", text, "seen in", int(votes.max()), "of", len(q.keys), pts[i][0].name)
        out.append(pts[i])
    return out


os.makedirs(o.out, exist_ok=True)
marks = anchors()
if o.times:
    jobs = [(f"t{t}", float(t.strip("d")), t.endswith("d")) for t in o.times.split(",")]
else:
    k, n = map(int, o.part.split("/"))
    first, same = {}, {}                                    # frames that would come out the same are drawn once
    for i, back in sorted(set(q.order())):
        q.m.pose(i / q.fps)
        p, name = q.m.c.p, f"{i:04d}{'d' * back}"
        look = [*(x for k in sorted(p.P) for x in (p.P[k], p.R[k])), *q.camera(i / q.fps), list(q.effort(i / q.fps, back).values())]
        key = np.concatenate([np.ravel(x) for x in look]).round(5).tobytes()
        same[name] = first.setdefault(key, name)
    with open(os.path.join(o.out, f"same{k}"), "w") as g:
        json.dump(same, g)
    os.replace(g.name, os.path.join(o.out, "same.json"))
    jobs = [(x, float(x.strip("d")) / q.fps, x.endswith("d")) for x in first.values()][k::n]
    print("frames", len(first), "of", len(same))
for name, t, back in jobs:
    path = os.path.join(o.out, name)
    if os.path.exists(path + ".json") and not o.times:
        continue
    pose(t, back)
    S.shoot(path + ".jpg")
    note = {"t": t, "level": {k: round(float(x), 3) for k, x in q.effort(t, back).items()}, "at": [screen(ob.data.vertices[v].co) for ob, v in marks]}
    if getattr(q, "angle", None):
        p = [q.m.c.p.P[k] for k in q.angle]
        u, w = A.unit(p[0] - p[1]), A.unit(p[2] - p[1])
        note["bend"] = {"at": [screen(x) for x in p], "deg": round(float(np.degrees(np.arccos(u @ w))), 1)}
    with open(path + ".json", "w") as g:
        json.dump(note, g)
    print("done", name, flush=True)
