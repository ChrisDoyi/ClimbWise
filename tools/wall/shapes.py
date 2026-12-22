"""Climbing holds as signed distance fields, turned into meshes with marching cubes.

A hold sits on the wall plane z=0 and sticks out towards +z. Its outline fits in radius ~1.
"""
import numpy as np
from scipy.ndimage import gaussian_filter
from skimage.measure import marching_cubes

STEP = 0.0105
LO, HI = np.array([-1.3, -1.3, -0.06]), np.array([1.3, 1.3, 1.0])
axes = [np.arange(a, b, STEP, dtype=np.float32) for a, b in zip(LO, HI)]
X, Y, Z = np.meshgrid(*axes, indexing="ij")


def smin(a, b, k):
    t = np.maximum(k - np.abs(a - b), 0) / k
    return np.minimum(a, b) - t * t * k * 0.25


def smax(a, b, k):
    return -smin(-a, -b, k)


def rot(a, x=None, y=None):
    x, y = X if x is None else x, Y if y is None else y
    c, s = np.cos(a), np.sin(a)
    return c * x + s * y, -s * x + c * y


def ell(c, r, x=None, y=None, z=None):
    x, y, z = (X if x is None else x), (Y if y is None else y), (Z if z is None else z)
    p = [(x - c[0]) / r[0], (y - c[1]) / r[1], (z - c[2]) / r[2]]
    k0 = np.sqrt(sum(q * q for q in p))
    k1 = np.sqrt(sum((q / s) ** 2 for q, s in zip(p, r)))
    return k0 * (k0 - 1) / np.maximum(k1, 1e-4)


def box(c, r, rad, x=None, y=None, z=None):
    x, y, z = (X if x is None else x), (Y if y is None else y), (Z if z is None else z)
    q = [np.abs(a - b) - s + rad for a, b, s in zip((x, y, z), c, r)]
    return np.sqrt(sum(np.maximum(v, 0) ** 2 for v in q)) + np.minimum(np.maximum(np.maximum(q[0], q[1]), q[2]), 0) - rad


def capsule(a, b, r):
    a, b = np.array(a, float), np.array(b, float)
    d = b - a
    t = np.clip(((X - a[0]) * d[0] + (Y - a[1]) * d[1] + (Z - a[2]) * d[2]) / (d @ d), 0, 1)
    return np.sqrt((X - a[0] - t * d[0]) ** 2 + (Y - a[1] - t * d[1]) ** 2 + (Z - a[2] - t * d[2]) ** 2) - r


def noise(seed, size):
    g = gaussian_filter(np.random.default_rng(seed).standard_normal(X.shape).astype(np.float32), size / STEP, mode="wrap")
    return g / g.std()


def facets(d, seed, n, depth, k):
    """Chisel n random planes off the outside, like the flat cuts on a shaped foam blank."""
    rng = np.random.default_rng(seed)
    for _ in range(n):
        az, el = rng.uniform(0, 2 * np.pi), rng.uniform(0.25, 1.35)
        v = np.array([np.cos(az) * np.cos(el), np.sin(az) * np.cos(el), np.sin(el)])
        side = X * v[0] + Y * v[1] + Z * v[2]
        reach = side[d < 0].max()
        d = smax(d, side - reach + depth * rng.uniform(0.5, 1.2), k)
    return d


# name: (sdf, bolt x, bolt y)
def jug():
    body = smin(ell((0, -0.16, 0.0), (1.02, 0.70, 0.62)), ell((0, 0.10, 0.42), (0.90, 0.32, 0.30)), 0.30)
    body = facets(body, 3, 7, 0.10, 0.10)
    scoop = smin(ell((0, 0.50, 0.40), (0.72, 0.40, 0.42)), ell((0, 0.28, 0.24), (0.62, 0.26, 0.17)), 0.12)
    base = ell((0, -0.02, 0), (1.0, 0.74, 0.17))
    d = smin(smax(body, -scoop, 0.07), smax(base, -scoop, 0.10), 0.10)
    d = smin(d, ell((0, 0.02, 0), (0.94, 0.70, 0.09)), 0.05)  # keep a thin back behind the scoop
    return d + 0.012 * noise(1, 0.16), 0, -0.34


def sloper():
    d = smin(ell((-0.05, 0, 0), (1.05, 0.95, 0.66)), ell((0.45, -0.30, 0.10), (0.55, 0.5, 0.45)), 0.3)
    d = facets(d, 11, 5, 0.13, 0.05)
    groove = capsule((-0.75, 0.42, 0.62), (0.55, 0.62, 0.50), 0.13)
    return smax(d, -groove, 0.10) + 0.010 * noise(2, 0.22), 0.02, -0.12


def crimp():
    x, y = rot(0.05)
    d = smin(box((0, -0.10, 0.10), (1.05, 0.40, 0.24), 0.14, x, y), box((-0.05, 0.10, 0.22), (0.92, 0.17, 0.26), 0.05, x, y), 0.10)
    d = facets(d, 21, 9, 0.07, 0.05)
    step = box((0.10, 0.36, 0.46), (0.62, 0.20, 0.17), 0.05, *rot(-0.07))
    dish = ell((-0.45, 0.32, 0.42), (0.34, 0.20, 0.20))
    return smax(smax(d, -step, 0.035), -dish, 0.05) + 0.010 * noise(4, 0.10), 0.0, -0.24


def pinch():
    x, y = rot(-0.06)
    bend = x + 0.10 * np.sin(y * 2.4)
    d = smin(box((0, 0, 0.30), (0.27, 1.0, 0.42), 0.20, bend, y), ell((0, 0, 0), (0.66, 1.08, 0.30), bend, y), 0.22)
    d = facets(d, 31, 6, 0.08, 0.06)
    for side, off in ((1, 0.32), (1, -0.22), (-1, 0.10), (-1, -0.44)):
        d = smax(d, -ell((side * 0.50, off, 0.50), (0.27, 0.26, 0.34), bend, y), 0.09)
    return d + 0.012 * noise(5, 0.14), 0.02, 0.0


def pocket():
    d = smin(ell((0, 0, 0), (1.02, 0.86, 0.62)), box((0, -0.05, 0.1), (0.74, 0.60, 0.40), 0.2), 0.2)
    d = facets(d, 41, 8, 0.09, 0.07)
    for cx, cy, r in ((-0.42, 0.20, 0.215), (0.08, 0.30, 0.20), (0.52, 0.14, 0.16)):
        hole = smin(ell((cx, cy, 0.60), (r * 1.25, r * 1.2, 0.20)), capsule((cx, cy - 0.10, 0.20), (cx, cy, 0.8), r), 0.10)
        d = smax(d, -hole, 0.07)
    return d + 0.012 * noise(6, 0.15), 0.0, -0.36


def flake():
    d = None
    for i, (w, h, z, a, ox, oy) in enumerate(((1.0, 0.62, 0.17, 0.10, 0, -0.05), (0.86, 0.50, 0.34, -0.12, -0.06, -0.02),
                                              (0.70, 0.38, 0.50, 0.16, 0.08, 0.02), (0.44, 0.24, 0.63, -0.05, -0.06, 0.03))):
        x, y = rot(a, X - ox, Y - oy)
        rough = 0.055 * noise(50 + i, 0.17)
        layer = smax(ell((0, 0, 0), (w, h, 9.0), x, y), np.abs(Z) - z - 0.10 * y - 0.05 * x, 0.03) + rough
        d = layer if d is None else smin(d, layer, 0.025)
    return smax(d, Z - 0.72, 0.05), 0.04, -0.06


def chip():
    d = facets(ell((0, -0.1, 0), (0.95, 0.80, 0.70)), 61, 8, 0.14, 0.05)
    return smax(d, -box((0, 0.72, 0.62), (0.95, 0.40, 0.34), 0.06), 0.05) + 0.012 * noise(7, 0.12), 0.0, -0.18


def volume():
    """A bolted plywood pyramid with a cut-off tip."""
    d = Z - 0.66
    for az, r, el in ((0.35, 0.62, 0.62), (2.55, 0.55, 0.55), (4.55, 0.60, 0.72)):
        v = (np.cos(az) * np.cos(el), np.sin(az) * np.cos(el), np.sin(el))
        d = np.maximum(d, X * v[0] + Y * v[1] + Z * v[2] - r * np.cos(el))
    return d + 0.006, None, None


SHAPES = dict(jug=jug, sloper=sloper, crimp=crimp, pinch=pinch, pocket=pocket, flake=flake, chip=chip, volume=volume)


def mesh(name):
    d, bx, by = SHAPES[name]()
    d = np.maximum(d, -Z - 0.03)   # flat back, just behind the wall plane
    bolt = None
    if bx is not None:
        r = np.hypot(X - bx, Y - by)
        front = np.argmax((d < 0)[:, :, ::-1], axis=2)
        i, j = np.argmin(abs(axes[0] - bx)), np.argmin(abs(axes[1] - by))
        top = axes[2][len(axes[2]) - 1 - front[i, j]]
        seat = max(top - 0.20, 0.10)
        d = smax(d, -np.maximum(r - 0.150, seat - Z), 0.03)
        bolt = (bx, by, float(seat))
    v, f, n, _ = marching_cubes(d, 0.0, spacing=(STEP,) * 3)
    return v + LO, f[:, ::-1], bolt
