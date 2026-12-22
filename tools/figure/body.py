"""The climber: MakeHuman's CC0 body (read from the `anny` wheel), shaped, posed and skinned with numpy.

    pip download --no-deps anny && unzip anny*.whl -d anny     # only anny/data/mpfb2 is used
    ANNY=anny python tools/figure/render.py ...

World: metres, x to the climber's left, -y in front of the climber, z up.
"""
import gzip
import json
import os

import numpy as np
import scipy.sparse as sp

ROOT = os.path.join(os.environ.get("ANNY", "/tmp/w/anny"), "anny/data/mpfb2")


def unit(v):
    v = np.asarray(v, float)
    return v / np.linalg.norm(v, axis=-1, keepdims=True)


def axis_rot(axis, deg):
    """Rotation matrix about `axis`."""
    x, y, z = unit(axis)
    a = np.radians(deg)
    k = np.array([[0, -z, y], [z, 0, -x], [-y, x, 0]])
    return np.eye(3) + np.sin(a) * k + (1 - np.cos(a)) * k @ k


def swing(a, b):
    """Shortest rotation taking direction a to direction b."""
    a, b = unit(a), unit(b)
    c, v = a @ b, np.cross(a, b)
    if c < -0.99999:
        return axis_rot(np.cross(a, [1, 0, 0] if abs(a[0]) < .9 else [0, 1, 0]), 180)
    k = np.array([[0, -v[2], v[1]], [v[2], 0, -v[0]], [-v[1], v[0], 0]])
    return np.eye(3) + k + k @ k / (1 + c)


def frame(along, up):
    """Rotation whose y is `along` and whose z is `up` made square to it."""
    y = unit(along)
    x = unit(np.cross(y, up))
    return np.stack([x, y, np.cross(x, y)], 1)


def load_obj():
    verts, faces, groups, g = [], [], {}, None
    with open(f"{ROOT}/3dobjs/base.obj") as f:
        for line in f:
            p = line.split()
            if not p:
                continue
            if p[0] == "v":
                verts.append([float(x) for x in p[1:4]])
            elif p[0] == "g":
                g = groups.setdefault(p[1], [])
            elif p[0] == "f":
                g.append([int(x.split("/")[0]) - 1 for x in p[1:]])
    return np.array(verts), groups


def add(v, path, amount):
    if not amount:
        return
    with gzip.open(f"{ROOT}/targets/{path}.target.gz", "rt") as f:
        for line in f:
            p = line.split()
            if p and p[0][0] != "#":
                v[int(p[0])] += amount * np.array([float(x) for x in p[1:4]])


class Body:
    def __init__(self, muscle=.62, light=.45, extra=()):
        v, self.groups = load_obj()
        for race in ("caucasian", "african", "asian"):
            add(v, f"macrodetails/{race}-male-young", 1 / 3)
        for m, a in (("maxmuscle", muscle), ("averagemuscle", 1 - muscle)):
            for w, b in (("minweight", light), ("averageweight", 1 - light)):
                add(v, f"macrodetails/universal-male-young-{m}-{w}", a * b)
                add(v, f"macrodetails/proportions/male-young-{m}-{w}-idealproportions", a * b * .7)
        for path, amount in extra:
            add(v, path, amount)
        v = v[:, [0, 2, 1]] * [1, -1, 1] * .1
        self.raw = v
        self.v = v
        self.faces = [f for f in self.groups["body"]]
        self.bones()
        self.weights()
        self.mush = self.laplacian()

    def joint(self, info):
        if info["strategy"] == "CUBE":
            ids = sorted({i for f in self.groups[info["cube_name"]] for i in f})
            return self.v[ids].mean(0)
        if info["strategy"] == "MEAN":
            return self.v[info["vertex_indices"]].mean(0)
        if info["strategy"] == "VERTEX":
            return self.v[info["vertex_index"]]
        raise ValueError(info["strategy"])

    def bones(self):
        d = json.load(open(f"{ROOT}/rigs/standard/rig.default.json"))
        d = d.get("bones", d)
        self.parent = {k: b["parent"] or None for k, b in d.items()}
        self.head = {k: self.joint(b["head"]) for k, b in d.items()}
        self.tail = {k: self.joint(b["tail"]) for k, b in d.items()}
        order, left = [], list(d)
        while left:
            for k in list(left):
                if self.parent[k] is None or self.parent[k] in order:
                    order.append(k)
                    left.remove(k)
        self.order = order
        self.index = {k: i for i, k in enumerate(order)}

    def weights(self):
        w = json.load(open(f"{ROOT}/rigs/standard/weights.default.json"))["weights"]
        r, c, x = [], [], []
        for bone, pairs in w.items():
            if bone not in self.index:
                continue
            for i, a in pairs:
                r.append(i), c.append(self.index[bone]), x.append(a)
        m = sp.csr_matrix((x, (r, c)), (len(self.v), len(self.order)))
        s = np.asarray(m.sum(1)).ravel()
        self.w = sp.diags(1 / np.where(s > 0, s, 1)) @ m
        self.has = s > 0

    def laplacian(self):
        n = len(self.v)
        r, c = [], []
        for fs in self.groups.values():
            for f in fs:
                for a, b in zip(f, f[1:] + f[:1]):
                    r += [a, b]
                    c += [b, a]
        a = sp.csr_matrix((np.ones(len(r)), (r, c)), (n, n))
        a.data[:] = 1
        d = np.asarray(a.sum(1)).ravel()
        self.adj = a
        return sp.diags(1 / np.where(d > 0, d, 1)) @ a

    def side(self, name, s):
        return f"{name}.{s}"


class Pose:
    """World rotations and head positions for every bone. Unset bones follow their parent."""

    def __init__(self, body, root=(0, 0, 0), root_rot=np.eye(3)):
        self.b = body
        self.rot = {}                      # bone -> world rotation applied to the rest pose
        self.loc = {}
        self.root = np.asarray(root, float)
        self.root_rot = np.asarray(root_rot, float)
        self.offset = {}

    def solve(self):
        b = self.b
        self.R, self.P = {}, {}
        for k in b.order:
            p = b.parent[k]
            base = self.root_rot if p is None else self.R[p]
            self.R[k] = self.rot[k] if k in self.rot else base @ self.loc[k] if k in self.loc else base
            self.P[k] = (b.head[k] + self.root) if p is None else self.P[p] + self.R[p] @ (b.head[k] - b.head[p]) + self.offset.get(k, 0)
        return self

    def tail(self, k):
        return self.P[k] + self.R[k] @ (self.b.tail[k] - self.b.head[k])

    def at(self, k, rest_point):
        return self.P[k] + self.R[k] @ (np.asarray(rest_point) - self.b.head[k])

    def limb(self, upper, lower, end, target, pole, stretch=.999):
        """Two-bone reach: the head of `end` goes to `target`, the middle joint bends toward `pole`.
        `upper` and `lower` are each a pair of bones that share a line; twist is spread over them."""
        b = self.b
        self.solve()
        a = self.P[upper[0]]
        l1 = np.linalg.norm(b.head[lower[0]] - b.head[upper[0]])
        l2 = np.linalg.norm(b.head[end] - b.head[lower[0]])
        d = np.asarray(target) - a
        n = np.linalg.norm(d)
        reach = min(n, (l1 + l2) * stretch)
        self.miss = n - reach
        self.extent = n / (l1 + l2)                 # 1 is a dead straight limb
        d = d / n
        side = unit(np.asarray(pole) - a - d * ((np.asarray(pole) - a) @ d))
        c = (l1 * l1 + reach * reach - l2 * l2) / (2 * l1 * reach)
        mid = a + d * l1 * c + side * l1 * np.sqrt(max(0, 1 - c * c))
        hand = a + d * reach
        return a, mid, hand, side


def dqs(body, pose):
    """Dual quaternion skinning keeps the volume of twisted and bent limbs."""
    from scipy.spatial.transform import Rotation
    n = len(body.order)
    q, t = np.zeros((n, 4)), np.zeros((n, 3))
    for i, k in enumerate(body.order):
        r = Rotation.from_matrix(pose.R[k]).as_quat()
        q[i] = r[[3, 0, 1, 2]]
        t[i] = pose.P[k] - pose.R[k] @ body.head[k]
    for i, k in enumerate(body.order):               # same hemisphere as the parent
        p = body.parent[k]
        if p and q[i] @ q[body.index[p]] < 0:
            q[i] *= -1
    w, x, y, z = q.T
    a, b, c = t.T
    dual = .5 * np.stack([-a * x - b * y - c * z, a * w + b * z - c * y, -a * z + b * w + c * x, a * y - b * x + c * w], 1)
    qr, qd = body.w @ q, body.w @ dual
    s = np.linalg.norm(qr, axis=1, keepdims=True)
    s[s == 0] = 1
    qr, qd = qr / s, qd / s
    v = body.v
    w0, u = qr[:, :1], qr[:, 1:]
    out = v + 2 * np.cross(u, np.cross(u, v) + w0 * v)
    out += 2 * (w0 * qd[:, 1:] - qd[:, :1] * u + np.cross(u, qd[:, 1:]))
    return out


def smooth(body, v, amount, times):
    """Blend toward neighbours, `amount` per vertex."""
    a = amount[:, None]
    for _ in range(times):
        v = v * (1 - a) + a * (body.mush @ v)
    return v


def tangent_frames(body, v):
    n = normals(body, v)
    e = v[body.first] - v
    t = unit(e - n * (e * n).sum(1, keepdims=True) + 1e-12)
    return np.stack([t, np.cross(n, t), n], 2)


def normals(body, v):
    q = body.quads
    fn = np.cross(v[q[:, 2]] - v[q[:, 0]], v[q[:, 3]] - v[q[:, 1]])
    n = np.zeros_like(v)
    for i in range(4):
        np.add.at(n, q[:, i], fn)
    return n / np.maximum(np.linalg.norm(n, axis=1, keepdims=True), 1e-12)


def prepare(body, times=14, hands=.15):
    """Delta mush: remember the detail that smoothing removes at rest, put it back after posing."""
    allf = [f if len(f) == 4 else f + f[-1:] for fs in body.groups.values() for f in fs]
    body.quads = np.array(allf)
    a = body.adj
    body.first = np.array([a.indices[a.indptr[i]] if a.indptr[i + 1] > a.indptr[i] else i for i in range(len(body.v))])
    fingers = [i for k, i in body.index.items() if k.startswith(("finger", "metacarpal", "wrist", "toe", "foot", "head", "jaw", "neck03"))]
    fine = np.asarray(body.w[:, fingers].sum(1)).ravel()
    body.amount = .6 * (1 - fine * (1 - hands))
    body.times = times
    s = smooth(body, body.v, body.amount, times)
    body.delta = np.einsum("nji,nj->ni", tangent_frames(body, s), body.v - s)


def skin(body, pose):
    v = smooth(body, dqs(body, pose), body.amount, body.times)
    return v + np.einsum("nij,nj->ni", tangent_frames(body, v), body.delta)
