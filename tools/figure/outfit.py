"""Clothes, climbing shoes and hair, all grown from the body so they move with it."""
import numpy as np
import scipy.sparse as sp
from scipy.ndimage import gaussian_filter
from scipy.spatial import cKDTree
from skimage.measure import marching_cubes

from body import normals, unit


def clip(faces, field):
    """Keep the part of each face where field > 0. New points are (i, j, t) mixes of two old ones."""
    points, index, out = [], {}, []

    def point(i, j, t):
        key = (i, j) if i <= j else (j, i)
        if key not in index:
            index[key] = len(points)
            points.append((i, j, t))
        return index[key]
    for f in faces:
        poly = []
        for i, j in zip(f, f[1:] + f[:1]):
            a, b = field[i], field[j]
            if a > 0:
                poly.append(point(i, i, 0))
            if (a > 0) != (b > 0):
                poly.append(point(i, j, a / (a - b)))
        if len(poly) > 2:
            out.append(poly)
    p = np.array(points)
    return p[:, 0].astype(int), p[:, 1].astype(int), p[:, 2:], out


class Garment:
    """A loose shell. `field` > 0 where there is cloth, `gap` is how far it stands off, per vertex."""

    def __init__(self, body, field, gap, ease=10):
        self.i, self.j, self.t, self.faces = clip(body.faces, field)
        self.gap, self.body, self.ease = gap, body, ease
        self.raw = field
        u = body.v
        self.bridge = .9 * np.clip(1.5 - np.abs(u[:, 0]) / .05, 0, 1) * np.clip((u[:, 1] + .01) / .02, 0, 1) * np.clip((u[:, 2] + .06) / .04, 0, 1) * np.clip((.27 - u[:, 2]) / .05, 0, 1)
        self.mask = np.clip(field / .02 + 2, 0, 1) * .7

    def shape(self, v):
        b = self.body
        for _ in range(60):                       # cloth spans the hollow at the back of the hips
            v = v + self.bridge[:, None] * (b.mush @ v - v)
        s = v.copy()
        a = self.mask[:, None]
        n0 = normals(b, v)
        s = s + n0 * self.gap[:, None]
        for _ in range(self.ease):
            s = s * (1 - a) + a * (b.mush @ s)
        short = self.gap * .55 + .002 - ((s - v) * n0).sum(1)             # never closer than this to the skin
        s = s + n0 * np.maximum(short, 0)[:, None]
        for _ in range(2):
            s = s * (1 - a * .5) + a * .5 * (b.mush @ s)
        return s[self.i] * (1 - self.t) + s[self.j] * self.t


def torso(body):
    """Weight each vertex has on trunk, arms and legs."""
    def total(*names):
        ids = [i for k, i in body.index.items() if k.startswith(names)]
        return np.asarray(body.w[:, ids].sum(1)).ravel()
    return total("spine", "breast", "clavicle", "pelvis", "root", "shoulder", "neck"), total("upperarm", "lowerarm", "wrist", "finger", "metacarpal"), total("upperleg", "lowerleg", "foot", "toe")


def tank(body):
    v = body.v
    x, y, z = np.abs(v[:, 0]), v[:, 1], v[:, 2]
    trunk, arm, leg = torso(body)
    back = y > .0
    neck = np.where(back, .60, .545) + 1.1 * np.maximum(x - .035, 0)              # scooped neck, higher behind
    hole = np.where(back, .098, .118) + .55 * np.maximum(.50 - z, 0) + 9 * np.maximum(.43 - z, 0)
    field = np.minimum.reduce([neck - z, (hole - x) * .9, z - .095])
    field = np.where(arm > .5, -np.abs(field) - .02, field)
    gap = .005 + .012 * np.clip((.42 - z) / .25, 0, 1)
    return Garment(body, field, gap + .010 * np.clip((.24 - z) / .08, 0, 1), 26)


def shorts(body, length=.30):
    v = body.v
    z = v[:, 2]
    trunk, arm, leg = torso(body)
    field = np.minimum(.165 - z, z + length - .11)
    field = np.where(arm > .3, -.1, field)
    gap = .006 + .026 * np.clip((.06 - z) / .24, 0, 1)
    return Garment(body, field, gap, 16)


def feet_verts(body, s):
    m = body.v[:, 0] > 0 if s == "L" else body.v[:, 0] < 0
    ids = sorted({i for f in body.faces for i in f})
    k = np.zeros(len(body.v), bool)
    k[ids] = True
    return np.where(k & m & (body.v[:, 2] < -.60))[0]


class Shoe:
    """A climbing shoe: the foot thickened, its toes merged and drawn to a point over the big toe."""

    def __init__(self, body, s, step=.0036):
        from trimesh import Trimesh
        ids = feet_verts(body, s)
        remap = -np.ones(len(body.v), int)
        remap[ids] = range(len(ids))
        tri = []
        for f in body.faces:
            g = [remap[i] for i in f]
            if min(g) >= 0:
                tri += [[g[0], g[a], g[a + 1]] for a in range(1, len(g) - 1)]
        v = body.v[ids]
        m = Trimesh(v, tri, process=False)
        pts, face = m.sample(60000, return_index=True, seed=3)
        facing = m.face_normals[face]
        lo, hi = v.min(0) - .03, v.max(0) + .03
        hi[2] = -.665
        n = np.ceil((hi - lo) / step).astype(int)
        grid = np.stack(np.meshgrid(*[lo[i] + step * np.arange(n[i]) for i in range(3)], indexing="ij"), -1)
        d, near = cKDTree(pts).query(grid.reshape(-1, 3))
        behind = np.einsum("ni,ni->n", grid.reshape(-1, 3) - pts[near], facing[near]) < 0
        sd = np.where(behind, -d, d).reshape(n)
        toe = np.clip((-.095 - grid[..., 1]) / .06, 0, 1)
        soft = gaussian_filter(sd, .0095 / step)
        sd = sd * (1 - toe) + (soft - .0055) * toe
        sd = gaussian_filter(sd, .0035 / step) - .0035
        z = grid[..., 2]
        sole = v[:, 2].min() - .004
        cuff = -.713 + .22 * (grid[..., 1] - .0) * (grid[..., 1] < 0)                    # low cut, dips to the front
        sd = np.maximum(sd, z - cuff)
        sd = np.maximum(sd, sole - z)
        vv, ff, _, _ = marching_cubes(sd, 0, spacing=(step,) * 3)
        self.v0 = vv + lo
        self.faces = ff[:, ::-1]
        self.sole = sole
        _, near = cKDTree(v).query(self.v0, k=6)
        w = sum(body.w[ids[near[:, i]]] for i in range(6)) / 6
        self.w = w.toarray()
        toes = [i for k, i in body.index.items() if k.startswith("toe") and k.endswith("." + s)]
        foot, big = body.index[f"foot.{s}"], body.index[f"toe2-1.{s}"]
        t = self.w[:, toes].sum(1)
        self.w[:] = 0
        t = np.clip((-.118 - self.v0[:, 1]) / .045, 0, 1)
        self.w[:, big], self.w[:, foot] = t, 1 - t
        self.w = sp.csr_matrix(self.w)

    def shape(self, body, pose):
        out = np.zeros_like(self.v0)
        for i in np.unique(self.w.nonzero()[1]):
            k = body.order[i]
            out += self.w[:, i].toarray() * (pose.P[k] + (self.v0 - body.head[k]) @ pose.R[k].T)
        return out


def scalp(body, p):
    """Above 0 where hair grows."""
    c = body.head["head"]
    top = body.v[[i for f in body.faces for i in f]][:, 2].max()
    x, y, z = p[:, 0], p[:, 1] - c[1], (p[:, 2] - c[2]) / (top - c[2])
    front = .74 - .10 * np.clip(np.abs(x) / .07, 0, 1) ** 3                           # hairline over the forehead
    line = np.interp(y, [-.10, -.055, -.02, .0, .03, .06, .12], [front.mean(), .70, .42, .34, .10, -.02, -.10])
    ear = (np.abs(x) > .079) & (p[:, 2] < c[2] + .075)
    return np.where(ear, -1, z - np.where(y < -.055, front, line))


def hair(body, count=60000, seed=4):
    """Short textured crop: strand roots and shapes on the resting head."""
    rng = np.random.default_rng(seed)
    v = body.v
    n = normals(body, v)
    c = body.head["head"]
    top = v[[i for f in body.faces for i in f]][:, 2].max()

    tri = np.array([[f[0], f[a], f[a + 1]] for f in body.faces for a in range(1, len(f) - 1)])
    keep = v[tri][:, :, 2].min(1) > c[2] - .05
    tri = tri[keep]
    p = v[tri]
    area = np.linalg.norm(np.cross(p[:, 1] - p[:, 0], p[:, 2] - p[:, 0]), axis=1)
    pick = rng.choice(len(tri), count * 3, p=area / area.sum())
    u = rng.random((count * 3, 2))
    u[u.sum(1) > 1] = 1 - u[u.sum(1) > 1]
    w = np.stack([1 - u.sum(1), u[:, 0], u[:, 1]], 1)
    root = np.einsum("ni,nij->nj", w, v[tri[pick]])
    nor = unit(np.einsum("ni,nij->nj", w, n[tri[pick]]))
    f = scalp(body, root)
    ok = f > rng.random(len(f)) * .05
    root, nor, f = root[ok][:count], nor[ok][:count], f[ok][:count]
    h = np.clip((root[:, 2] - c[2]) / (top - c[2]), 0, 1)
    length = .005 + .021 * np.clip((h - .38) / .4, 0, 1)                       # faded sides, longer top
    length *= rng.uniform(.75, 1.15, len(root))
    clump = cKDTree(root[::60])
    _, near = clump.query(root)
    wave = rng.normal(size=(len(root[::60]), 3))[near]
    lean = unit(np.stack([root[:, 0] * 4, np.where(root[:, 1] < c[1] - .02, -.35, .5), -.25 + 0 * h], 1) + wave * .3)
    k = np.linspace(0, 1, 5)[None, :, None]
    curl = nor[:, None] * (1 - .55 * k) + lean[:, None] * k * .9 + rng.normal(size=(len(root), 1, 3)) * .07
    pts = root[:, None] + curl * k * length[:, None, None]
    return pts


def brows(body, seed=5):
    """Eyebrow hairs, laid outward along the brow ridge."""
    rng = np.random.default_rng(seed)
    v, n = body.v, normals(body, body.v)
    ids = np.array(sorted({i for f in body.faces for i in f}))
    face = ids[(v[ids, 1] < body.head["head"][1] - .05)]
    tree = cKDTree(v[face][:, [0, 2]])
    eye = body.head["eye.L"]
    out = []
    for m in (1, -1):
        t = rng.random(420)
        x = m * (eye[0] - .017 + t * .043)
        z = eye[2] + .0205 + .006 * np.sin(np.clip(t * 1.25, 0, 1) * np.pi * .75) + rng.normal(size=420) * .0016 * (1.2 - t)
        d, near = tree.query(np.stack([x, z], 1), k=4)
        w = 1 / (d + 1e-5)
        w /= w.sum(1, keepdims=True)
        y = (v[face][near][:, :, 1] * w).sum(1)
        nn = unit((n[face][near] * w[:, :, None]).sum(1))
        root = np.stack([x, y, z], 1)
        dirn = unit(np.stack([m * np.ones(420), nn[:, 1] * 0 - .12, .55 - t * 1.0], 1) + rng.normal(size=(420, 3)) * .12)
        k = np.linspace(0, 1, 4)[None, :, None]
        out.append(root[:, None] + dirn[:, None] * k * .0075 + nn[:, None] * .0007)
    return np.concatenate(out)
