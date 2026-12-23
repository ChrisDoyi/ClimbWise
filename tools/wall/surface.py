"""Paint what the app's pages are made of: wall panels, plywood, chalk marks and cut-out holds.

    v/bin/python tools/wall/surface.py static/wall
Reads the hold atlases that render.py baked there, so run that first. Writes
  paint.webp           seamless old chalk and rubber on grey, for hard-light over any paint
  wood.webp            seamless birch plywood
  ring, tick, rub      chalk marks: a circle, a tick and a seamless rub to use as a mask
  tape-<name>.webp     torn climbing tape, cut up for border-image
  cut-<shape>.webp     each hold in colour on a transparent ground, with its shadow
  days.webp            the seven holds of the week in a row, Sunday first
"""
import sys

import numpy as np
from PIL import Image
from scipy.ndimage import gaussian_filter, zoom

OUT = sys.argv[1]


def noise(shape, sx, sy, seed):
    """Seamless noise with features about sx by sy pixels, 0 mean, unit deviation."""
    g = np.random.default_rng(seed).standard_normal(shape)
    g = gaussian_filter(g, (sy / 2, sx / 2), mode="wrap")
    return (g - g.mean()) / g.std()


def step(a, b, v):
    t = np.clip((v - a) / (b - a), 0, 1)
    return t * t * (3 - 2 * t)


def save(name, rgb, alpha=None, quality=78):
    a = np.clip(rgb, 0, 1)
    if alpha is not None:
        a = np.dstack([a, np.clip(alpha, 0, 1)])
    Image.fromarray((a * 255 + .5).astype(np.uint8)).save(f"{OUT}/{name}.webp", quality=quality, method=6, alpha_quality=80)


def tooth(shape, seed):
    return noise(shape, 2.4, 2.4, seed) * .7 + noise(shape, 6, 6, seed + 1) * .5


# ---------- painted panel: sandy grain, old chalk and rubber. Quiet, because words sit on it.
N = 768
yy, xx = np.mgrid[0:N, 0:N].astype(float)
rng = np.random.default_rng(5)
grain = tooth((N, N), 1)
chalk, rubber = np.zeros((N, N)), np.zeros((N, N))
for i in range(34):
    x0, y0, a = rng.uniform(0, N), rng.uniform(0, N), rng.normal(np.pi / 2, .4)
    dx, dy = (xx - x0 + N / 2) % N - N / 2, (yy - y0 + N / 2) % N - N / 2
    u, v = dx * np.cos(a) + dy * np.sin(a), -dx * np.sin(a) + dy * np.cos(a)
    if i < 22:
        rubber = np.maximum(rubber, np.exp(-(v / rng.uniform(2, 5)) ** 2) * step(34, 6, abs(u + .25 * v)) * rng.uniform(.3, .9))
    else:
        w, n = rng.uniform(13, 20), rng.uniform(60, 90)
        fingers = .5 + .5 * np.cos(v / w * 7.5 + rng.uniform(0, 6))
        chalk = np.maximum(chalk, np.exp(-(v / w) ** 4) * step(n, -n * .3, u) * step(-n, -n * .7, u) * fingers * rng.uniform(.4, 1))
chalk = chalk * np.clip(.35 + .6 * grain, 0, 1) * .34 + .10 * step(.3, 2.4, noise((N, N), 130, 130, 9)) * np.clip(.5 + .5 * grain, 0, 1)
light = np.clip(np.clip(grain, 0, None) * .022 + chalk, 0, 1)[..., None]
dark = np.clip(np.clip(-grain, 0, None) * .05 + rubber * np.clip(.4 + .5 * grain, 0, 1) * .38, 0, 1)[..., None]
shade = .5 * (1 - dark)                                      # .5 leaves the paint as it is
save("paint", np.repeat(shade + (1 - shade) * light * .94, 3, 2), None, 62)

# ---------- birch plywood: long grain, a few darker rings, fine pores
g = noise((N, N), 460, 7, 20) * .5 + noise((N, N), 300, 26, 21) * .7
warp = noise((N, N), 330, 120, 22)
rings = np.sin(2 * np.pi * (yy / 96 + .55 * warp)) * step(-.4, 1.4, noise((N, N), 380, 150, 23))
pores = np.clip(noise((N, N), 26, 1.6, 24) - 1.5, 0, 1.5)
v = 1 + .032 * g - .045 * np.clip(rings, 0, 1) - .10 * pores + .012 * noise((N, N), 2, 2, 25)
wood = np.array([.835, .675, .475]) * v[..., None] ** np.array([.9, 1.1, 1.5])
chalky = chalk[..., None] * .9
save("wood", wood * (1 - chalky) + np.array([.97, .95, .92]) * chalky, None, 72)


# ---------- chalk marks: a stroke is thick powder that only catches on the high grains
def mark(name, size, path, width, seed):
    k = 2
    h, w = size[1] * k, size[0] * k
    y, x = np.mgrid[0:h, 0:w].astype(float) / k
    d, along = np.full((h, w), 1e9), np.zeros((h, w))
    n = len(path)
    for i in range(n - 1):
        (ax, ay), (bx, by) = path[i], path[i + 1]
        t = np.clip(((x - ax) * (bx - ax) + (y - ay) * (by - ay)) / ((bx - ax) ** 2 + (by - ay) ** 2 + 1e-9), 0, 1)
        q = np.hypot(x - ax - t * (bx - ax), y - ay - t * (by - ay))
        along = np.where(q < d, (i + t) / (n - 1), along)
        d = np.minimum(d, q)
    t = tooth((h, w), seed)
    press = .8 + .25 * np.sin(along * 9 + seed) + .15 * noise((h, w), 60, 60, seed + 3)
    edge = d + 1.1 * noise((h, w), 5, 5, seed + 4) * .7
    body = step(width * .62, width * .28, edge) * np.clip(.95 + .42 * t, 0, 1) * press
    dust = step(width * 1.5, width * .3, d) * np.clip(t - .6, 0, 1) * .4
    save(name, np.ones((h, w, 3)) * [.99, .97, .94], np.clip(body + dust, 0, 1), 70)


turn = np.linspace(-2.2, 4.55, 90)
mark("ring", (120, 120), [(60 + (47 + 2.6 * np.sin(a * 2 + 1) - 3.2 * (i / 90)) * np.cos(a), 60 + (45 + 2 * np.cos(a * 3) + 3.4 * (i / 90)) * np.sin(a)) for i, a in enumerate(turn)], 6.5, 31)
mark("tick", (64, 56), [(9, 31), (15, 36), (24, 47), (30, 38), (42, 20), (56, 8)], 8.5, 41)
t = tooth((256, 256), 51)
streak = noise((256, 256), 5, 90, 53)
save("rub", np.ones((256, 256, 3)), np.clip(.97 + .15 * t + .10 * streak, .35, 1), 60)

# ---------- holds, lit from the upper left like the wall on Home
PAINT = {"coral": (1.0, .235, .125), "yellow": (1.0, .56, .03), "teal": (.02, .50, .40), "wood": (.60, .38, .19)}
LOOK = {"jug": "coral", "crimp": "yellow", "pinch": "teal", "pocket": "coral", "sloper": "teal", "chip": "yellow", "flake": "coral", "volume": "wood"}


def cut(shape, paint):
    atlas = np.asarray(Image.open(f"{OUT}/{shape}.webp").convert("L"), float) / 255
    s = atlas.shape[0] // 4
    tile = [atlas[r * s:r * s + s, c * s:c * s + s] for r in range(4) for c in range(4)]
    lamps = [x ** 2 * 1.75 for x in tile[:7]]
    lit = .58 * lamps[2] + .42 * lamps[1]
    sky, mask, dusty, metal = lamps[6], tile[7], tile[11], tile[12]
    base = np.array(paint) * (1 + .25 * (tile[13] - .5))[..., None]
    base = base * (1 - .62 * dusty[..., None]) + .80 * .62 * dusty[..., None]
    base = base * (1 - metal[..., None]) + .22 * metal[..., None]
    rgb = base * (.78 * lit + .30 * sky)[..., None]
    nx, ny = tile[8] * 2 - 1, tile[9] * 2 - 1
    nz = np.sqrt(np.clip(1 - nx ** 2 - ny ** 2, .02, 1))
    gleam = np.clip(nx * -.28 + ny * .42 + nz * .86, 0, 1) ** 26 * lit
    rgb = np.clip(rgb + .10 * gleam[..., None], 0, None)
    rgb = np.clip(rgb / (1 + .16 * rgb), 0, 1) ** (1 / 2.2)
    shade = np.clip(1 - (.62 * np.clip(lit, 0, 1) + .38 * np.clip(sky, 0, 1)), 0, 1)
    shade = step(.06, .75, shade) * .62 * (1 - mask)
    alpha = mask + shade
    rgb = np.where(mask[..., None] > .02, rgb, 0) * (mask / np.maximum(alpha, 1e-3))[..., None]
    ys, xs = np.where(mask > .5)
    pad = 26
    y0, y1, x0, x1 = max(ys.min() - pad // 2, 0), min(ys.max() + pad * 2, s), max(xs.min() - pad, 0), min(xs.max() + pad, s)
    h, w = y1 - y0, x1 - x0   # the shadow runs out before the picture does
    fade = np.minimum(np.minimum(np.arange(w), w - 1 - np.arange(w))[None] / 24, np.minimum(np.arange(h) + 24, h - 1 - np.arange(h))[:, None] / 40)
    alpha[y0:y1, x0:x1] = np.maximum(alpha[y0:y1, x0:x1] * np.clip(fade, 0, 1), mask[y0:y1, x0:x1])
    return rgb[y0:y1, x0:x1], alpha[y0:y1, x0:x1]


for shape, paint in LOOK.items():
    save("cut-" + shape, *cut(shape, PAINT[paint]), 80)

# The colours are --day-0 to --day-6 in static/app.css. Sunday first, like Date.getDay().
DAYS = [("jug", "red", "#ff5a4f"), ("sloper", "blue", "#4aa8ff"), ("jug", "yellow", "#ffc62e"), ("crimp", "green", "#4fd36b"),
        ("pinch", "pink", "#ff7fb8"), ("pocket", "orange", "#ff8a2b"), ("flake", "purple", "#b592ff")]
S = 108
row = Image.new("RGBA", (S * 7, S))
for i, (shape, _, color) in enumerate(DAYS):
    rgb, alpha = cut(shape, [(int(color[j:j + 2], 16) / 255) ** 2.2 for j in (1, 3, 5)])
    one = Image.fromarray((np.clip(np.dstack([rgb, alpha]), 0, 1) * 255 + .5).astype(np.uint8))
    one.thumbnail((S, S), Image.LANCZOS)
    row.paste(one, (S * i + (S - one.width) // 2, (S - one.height) // 2))
row.save(f"{OUT}/days.webp", quality=82, method=6)


# ---------- climbing tape: woven cotton, creased where it was pressed on, torn by hand at both ends
# Cut in three for border-image: a torn end, a middle that repeats, the other torn end.
def tape(name, height, color, seed, end=26, middle=150, margin=8, k=2):
    r = np.random.default_rng(seed)
    H, W, M = height * k, (end * 2 + middle) * k, margin * k
    full = (H + 2 * M, W + 2 * M)
    y, x = np.mgrid[0:full[0], 0:full[1]].astype(float)
    y, x = y - M, x - M
    mid = (x - end * k) % (middle * k)                      # everything in the middle repeats

    def loop(sx, sy, s):                                    # noise that repeats with the middle
        n = noise((full[0], middle * k), sx, sy, s)
        return n[:, mid[0].astype(int)]

    # threads: warp runs along the strip, weft across it, over and under each other
    pitch = 2.35
    wob = .5 * loop(40, 9, seed + 1)
    weft_n = round(middle * k / pitch)
    a, b = np.pi * (y + wob) / pitch, np.pi * weft_n * mid / (middle * k) + .35 * loop(8, 50, seed + 2)
    over = np.sign(np.sin(a) * np.sin(b))
    weave = np.where(over > 0, np.abs(np.sin(a)) ** .6 * (.72 + .28 * np.abs(np.sin(b))), np.abs(np.sin(b)) ** .6 * (.62 + .2 * np.abs(np.sin(a))))
    slub = loop(30, 1.6, seed + 3) * .5 + loop(1.6, 24, seed + 4) * .5
    # creases: a few soft folds running across, plus the ripple of a strip pulled tight
    folds = np.zeros(full)
    for _ in range(7):
        c, slope, w, amp = r.uniform(0, middle * k), r.normal(0, .45), r.uniform(2.5, 6), r.uniform(-1, 1)
        d = (mid - c - slope * (y - H / 2) + middle * k / 2) % (middle * k) - middle * k / 2
        folds += amp * np.exp(-(d / w) ** 2) * (.4 + .6 * step(-1, 1, loop(30, 40, seed + 7)))
    relief = folds * 2.3 + loop(26, 30, seed + 5) * .8 + weave * .85
    gx, gy = np.gradient(relief, axis=1), np.gradient(relief, axis=0)
    lit = 1 + np.clip(.19 * gx + .25 * gy, -.32, .24) + .10 * (weave - .6) + .028 * slub
    # each lengthwise thread tears at its own place
    rows = np.floor((y + M) / pitch).astype(int)
    count = rows.max() + 1

    def tear():
        t = gaussian_filter(r.standard_normal(count), 3.5) * 13 + r.standard_normal(count) * 1.5
        t = t - t.min() + 1
        loose = r.random(count) < .12
        return np.minimum(np.where(loose, t - r.uniform(3, 9, count), t), end * k * .8)
    left, right = tear()[rows], tear()[rows]
    inside = step(-1, 1, x - left) * step(-1, 1, W - x - right)
    rough = .7 * loop(5, 50, seed + 6)
    inside *= step(-.8, .8, y - rough - 1) * step(-.8, .8, H - y + rough - 1)
    near = np.minimum(np.minimum(y, H - y), np.minimum(x - left, W - x - right))
    lit *= .93 + .07 * step(0, 7, near)
    grime = np.clip(loop(46, 30, seed + 9) - .5, 0, 1.6) * .06
    base = np.array([int(color[i:i + 2], 16) / 255 for i in (1, 3, 5)]) ** 2.2
    rgb = (base * (lit * (1 - grime))[..., None] ** 1.6)
    rgb = np.clip(rgb, 0, 1) ** (1 / 2.2)
    solid = inside * (.97 - .10 * (weave < .25))
    lift = np.roll(gaussian_filter(inside, 2.6 * k / 2), (3, 1), (0, 1)) * .34 + np.roll(gaussian_filter(inside, .9), (1, 0), (0, 1)) * .3
    alpha = solid + (1 - solid) * np.clip(lift, 0, .6)
    rgb = rgb * (solid / np.maximum(alpha, 1e-3))[..., None]
    save(name, rgb, alpha, 74)


for name, color in [(d[1], d[2]) for d in DAYS]:
    tape("tape-" + name, 56, color, 120)
tape("tape-black", 56, "#2b2030", 140)
tape("tape-label", 32, "#efe6d6", 210, end=16, middle=90, margin=6)
