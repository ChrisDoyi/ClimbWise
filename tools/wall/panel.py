"""Paint the wall itself: a seamless 2.4 x 2.4 unit square of textured, used gym panels.

    v/bin/python tools/wall/panel.py static/wall
Writes panel.webp (colour) and panel-n.webp (red, green: normal; blue: gloss).
"""
import sys

import numpy as np
from PIL import Image
from scipy.ndimage import gaussian_filter, zoom

N, UNITS = 1536, 2.4
PX = N / UNITS
rng = np.random.default_rng(8)
yy, xx = np.mgrid[0:N, 0:N].astype(np.float32) / PX   # units, y down


def cloud(px, seed=None, stretch=1):
    """Seamless noise with features about px pixels wide, 0 mean, unit deviation."""
    r = np.random.default_rng(seed) if seed is not None else rng
    k = max(1, int(px / 6))
    n = N // k if N % k == 0 else N // [d for d in range(k, 0, -1) if N % d == 0][0]
    k = N // n
    g = gaussian_filter(r.standard_normal((n, n)), (px / k / 2, px * stretch / k / 2), mode="wrap")
    g = zoom(g, k, order=1, mode="grid-wrap", grid_mode=True) if k > 1 else g
    return ((g - g.mean()) / g.std()).astype(np.float32)


def fractal(px, octaves, seed, gain=.55, stretch=1):
    v = sum(gain ** i * cloud(max(px / 2 ** i, 1.2), seed + i, stretch) for i in range(octaves))
    return v / v.std()


def step(a, b, v):
    t = np.clip((v - a) / (b - a), 0, 1)
    return t * t * (3 - 2 * t)


def wrap(d):
    return (d + UNITS / 2) % UNITS - UNITS / 2


# paint with sand in it, rolled over plywood
sand = cloud(2.2, 1) * .5 + cloud(4.5, 2) * .6 + np.maximum(cloud(7, 3) - 1.1, 0) * 1.6
roller = fractal(46, 3, 10, stretch=1.6)
height = sand * .55 + roller * .5
tone = 1 + .05 * fractal(300, 4, 20) + .035 * sand
base = np.array([.088, .040, .125], np.float32)
color = base[None, None] * tone[..., None]
gloss = .30 + .05 * sand

# seams between panels, with worn edges showing bare plywood
wood = np.array([.52, .36, .20], np.float32)
ply = 1 + .22 * fractal(24, 4, 30, stretch=9)
seam = np.minimum(np.abs(wrap(xx - .15)), np.where(np.abs(wrap(xx - 1.35)) < 1, np.abs(wrap(xx - 1.35)), 9))
seam = np.minimum(seam, np.minimum(np.abs(wrap(yy - .45)), np.abs(wrap(yy - 1.65))))
worn = step(.35, .75, .5 + .45 * fractal(30, 4, 40) - seam * 105 + .15)
chip = step(3.05, 3.2, fractal(26, 5, 44, .6) + 1.0 * step(.06, 0, seam))
bare = np.clip(np.maximum(worn * .8, chip), 0, 1)
color = color * (1 - bare[..., None]) + (wood * ply[..., None]) * bare[..., None]
height -= bare * 2.4
gap = step(.0052, .0030, seam)
color *= (1 - .93 * gap)[..., None]
height -= gap * 9
gloss *= 1 - .7 * np.maximum(bare, gap)

# T-nuts every .3 units
bx, by = (xx + .15) % .3 - .15, (yy + .15) % .3 - .15
r = np.hypot(bx, by) + .0006 * cloud(8, 50)
ring = step(.0165, .0150, r) * step(.0098, .0108, r)
dish = step(.0225, .0165, r)
hole = step(.0108, .0098, r)
cell = np.floor((xx + .15) / .3) * 7 + np.floor((yy + .15) / .3) * 13
tint = .8 + .4 * ((np.sin(cell * 12.9898) * 43758.5453) % 1)
thread = .75 + .25 * np.sin(np.arctan2(by, bx) * 3 + r * 5200)
color = color * (1 - .45 * dish * (1 - ring))[..., None]
color = color * (1 - ring[..., None]) + (np.array([.40, .37, .36]) * tint[..., None] * ring[..., None])
color = color * (1 - hole[..., None]) + (np.array([.016, .012, .018]) * thread[..., None]) * hole[..., None]
height = height * (1 - np.maximum(dish, hole)) - 5 * dish * (1 - ring) - 2 * ring - 14 * hole
gloss = gloss * (1 - ring) + .95 * ring
gloss *= 1 - hole
grime = step(.075, .02, r) * np.clip(.35 + .3 * fractal(18, 3, 55), 0, 1)
color *= (1 - .35 * grime * (1 - ring))[..., None]

# small countersunk wood screws along the seams
for sx, sy in [(.15 + s * .035, y) for y in np.arange(.0, 2.4, .3) + .02 for s in (-1, 1)] + \
              [(1.35 + s * .035, y) for y in np.arange(.15, 2.4, .3) + .02 for s in (-1, 1)]:
    dx, dy = wrap(xx - sx), wrap(yy - sy)
    q = np.hypot(dx, dy)
    a = sx * 40 + sy * 17
    u, w = dx * np.cos(a) + dy * np.sin(a), -dx * np.sin(a) + dy * np.cos(a)
    head = step(.0088, .0078, q)
    cross = head * np.maximum(step(.0018, .0010, abs(u)) * step(.0058, .005, abs(w)), step(.0018, .0010, abs(w)) * step(.0058, .005, abs(u)))
    rim = step(.0115, .0085, q)
    color = color * (1 - .5 * rim * (1 - head))[..., None]
    color = color * (1 - head[..., None]) + np.array([.30, .27, .25]) * (1 - .85 * cross)[..., None] * head[..., None]
    height = height * (1 - head) - 3 * rim * (1 - head) - 5 * cross
    gloss = gloss * (1 - head) + .8 * head

# black rubber from shoes, always dragged downwards, and chalk: hand-width smears and dust
rubber = np.zeros((N, N), np.float32)
chalk = np.zeros((N, N), np.float32)
for i in range(120):
    x0, y0 = rng.uniform(0, UNITS, 2)
    a = rng.normal(np.pi / 2, .35)
    dx, dy = wrap(xx - x0), wrap(yy - y0)
    u, v = dx * np.cos(a) + dy * np.sin(a), -dx * np.sin(a) + dy * np.cos(a)
    if i < 84:
        L, W = rng.uniform(.03, .11), rng.uniform(.004, .013)
        rubber = np.maximum(rubber, np.exp(-(v / W) ** 2) * step(L, L * .2, np.abs(u + .25 * v)) * rng.uniform(.35, 1))
    else:
        L, W = rng.uniform(.10, .26), rng.uniform(.035, .06)
        fingers = .55 + .45 * np.cos(v / W * 7.5 + rng.uniform(0, 6))
        chalk = np.maximum(chalk, np.exp(-(v / W) ** 4) * step(L, -L * .3, u) * step(-L, -L * .7, u) * fingers * rng.uniform(.3, .9))
tooth = np.clip(.5 + .5 * (sand * .8 + .5 * cloud(9, 60)), 0, 1)   # only the high grains pick it up
rubber = np.clip(rubber * (.25 + 1.1 * tooth) * (1 - gap), 0, 1)
chalk = np.clip(chalk * (.05 + 1.3 * tooth ** 1.6) * step(-1.6, .9, fractal(60, 4, 65)) + .13 * step(.2, 2.4, fractal(240, 5, 70)) * tooth, 0, 1) * (1 - .8 * gap)
chalk = np.clip(chalk + step(2.75, 3.3, cloud(3.2, 80)) * .5 * step(-.5, 1.5, fractal(200, 3, 81)), 0, 1)
color = color * (1 - .75 * rubber[..., None]) + np.array([.018, .015, .020]) * .75 * rubber[..., None]
color = color * (1 - .72 * chalk[..., None]) + np.array([.74, .70, .74]) * .72 * chalk[..., None]
gloss *= 1 - .6 * chalk

gy = (np.roll(height, -1, 0) - np.roll(height, 1, 0)) * .5
gx = (np.roll(height, -1, 1) - np.roll(height, 1, 1)) * .5
k = .34
nx, ny = -gx * k, gy * k   # y up
length = np.sqrt(nx * nx + ny * ny + 1)
normal = np.stack([nx / length * .5 + .5, ny / length * .5 + .5, np.clip(gloss, 0, 1)], -1)
occl = np.clip(1 + .05 * (height - gaussian_filter(height, 5, mode="wrap")), .45, 1.12)
color = np.clip(color * occl[..., None], 0, 1) ** (1 / 2.2)

out = sys.argv[1]
for a, name, q in ((color, "panel", 82), (normal, "panel-n", 84)):
    Image.fromarray((np.clip(a, 0, 1) * 255 + .5).astype(np.uint8)).save(f"{out}/{name}.webp", quality=q, method=6)
