"""The see-through climber: muscles from atlas.py on our body, a plain head, hands and feet, a clean studio.

Working muscles are named in `WORK`; `heat` lights each group from 0 (resting) to 1 (working hard).
"""
import re

import bpy
import mathutils
import mathutils.bvhtree
import numpy as np
import scipy.sparse

import atlas
import body as B
import scene as S
from body import unit

IDLE, PALE, BONE, SKIN = "#a99db3", "#e9e2ea", "#ded3c6", "#6f6180"
MAIN, HELP, LONG = "#ff4a2e", "#ffb02e", "#22c7ba"          # works most, helps, gets stretched

# the atlas names the trapezius parts the other way up
GROUPS = {
    "lats": r"Latissimus", "teres": r"Teres major", "low traps": r"Descending part of trapezius", "mid traps": r"Transverse part of trapezius|Rhomboid",
    "upper traps": r"Ascending part of trapezius|Levator scapulae", "rear delts": r"spinal part of deltoid", "side delts": r"Acromial part of deltoid",
    "front delts": r"Clavicular part of deltoid", "rotator cuff": r"Infraspinatus|Teres minor|Supraspinatus|Subscapularis", "serratus": r"Serratus anterior",
    "chest": r"ectoralis major|Pectoralis minor", "biceps": r"biceps brachii", "brachialis": r"Brachialis", "triceps": r"triceps brachii|Anconeus",
    "brachioradialis": r"Brachioradialis", "finger flexors": r"flexor digitorum superficialis|Flexor digitorum profundus", "wrist flexors": r"[Ff]lexor carpi|Palmaris longus",
    "extensors": r"Extensor digitorum\.|Extensor carpi radialis|extensor carpi ulnaris|Extensor digiti minimi|Extensor indicis", "pronators": r"[Pp]ronator", "supinator": r"Supinator",
    "thumb": r"[Ff]lexor pollicis|Opponens pollicis|Abductor pollicis brevis|adductor pollicis",
    "hand": r"(interossei|Lumbrical|digiti minimi).*of hand", "abs": r"Rectus abdominis", "obliques": r"abdominal oblique", "deep core": r"Transversus abdominis",
    "back extensors": r"Longissimus|Iliocostalis|Spinalis|Multifidus", "glutes": r"Gluteus maximus", "side glutes": r"Gluteus medius|Gluteus minimus|Tensor fasciae",
    "hip flexors": r"Psoas|Iliacus|Rectus femoris|Sartorius", "quads": r"Vastus|Rectus femoris", "hamstrings": r"[Bb]iceps femoris|Semitendinosus|Semimembranosus",
    "adductors": r"[Aa]dductor (longus|brevis|magnus|minimus)|Gracilis|Pectineus", "calves": r"gastrocnemius|Soleus|Plantaris", "shins": r"Tibialis anterior|Extensor (digitorum|hallucis) longus",
    "ankle": r"Fibularis|Tibialis posterior",
}


def group(name):
    """A test for whether a muscle belongs to this group; `calves` means both sides, `calves.l` only the left."""
    name, _, side = name.partition(".")
    r = re.compile(GROUPS[name])
    return lambda k: bool(r.search(k)) and (not side or k.endswith("." + side))


SHEETS = re.compile(r"Latissimus|ectoralis|Teres major|Serratus anterior|Subscapularis|Descending part of trap")   # pulled straight, they do not bulge
FLAT = re.compile(r"trapezius|Rhomboid|Infraspinatus|Teres|abdominal|abdominis|Gluteus medius")
HIDDEN = re.compile(r"ntercostal|nterspinal|ntertransvers|Rotatores|Levatores|Transversus thoracis|capitis|Transversalis|Coccyx")


class Driven:
    """The parts of a body that `dqs` needs, for other points hung on the same bones."""

    def __init__(self, b, v, w):
        self.order, self.index, self.parent, self.head, self.v, self.w = b.order, b.index, b.parent, b.head, v, w


def straight(d, p):
    """Plain blending: a sheet of muscle takes the short way between its bones."""
    out, cols = np.zeros_like(d.v), d.w.tocsc()
    for j in np.unique(d.w.indices):
        k = d.order[j]
        w = cols[:, j].toarray()
        out += w * (p.P[k] + (d.v - d.head[k]) @ p.R[k].T)
    return out


def muscle_mat(tendon=.30):
    m = S.Mat("muscle", IDLE, .52)
    info = m.node("ObjectInfo")
    pale = m.node("Attribute")
    pale.attribute_name = "pale"
    clay = m.node("Mix", {"Factor": pale.outputs["Fac"]}, data_type="RGBA")
    clay.inputs[6].default_value, clay.inputs[7].default_value = S.lin(IDLE), S.lin(PALE)
    lit = m.node("Mix", {"Factor": pale.outputs["Fac"]}, data_type="RGBA")
    m.t.links.new(info.outputs["Color"], lit.inputs[6])
    warm = m.node("Mix", {"Factor": tendon}, data_type="RGBA")
    m.t.links.new(info.outputs["Color"], warm.inputs[7])
    warm.inputs[6].default_value = S.lin(PALE)
    m.t.links.new(warm.outputs[2], lit.inputs[7])
    out = m.node("Mix", {"Factor": info.outputs["Alpha"]}, data_type="RGBA")
    m.t.links.new(clay.outputs[2], out.inputs[6])
    m.t.links.new(lit.outputs[2], out.inputs[7])
    fib = m.node("Attribute")
    fib.attribute_name = "fibre"
    noise = m.node("TexNoise", {"Vector": fib.outputs["Vector"], "Scale": 1., "Detail": 3})
    ramp = m.node("MapRange", {"Value": noise.outputs["Fac"], "From Min": .35, "From Max": .65, "To Min": .80, "To Max": 1.08})
    tint = m.node("VectorMath", {0: out.outputs[2]}, operation="SCALE")
    m.t.links.new(ramp.outputs[0], tint.inputs["Scale"])
    m.set("Base Color", tint.outputs[0])
    m.bump(noise.outputs["Fac"], .22, .0012)
    for q in m.t.nodes:
        if q.type == "BUMP":                                          # fibres stand out when the muscle is tight
            tight = m.node("MapRange", {"Value": info.outputs["Alpha"], "To Min": .15, "To Max": .75})
            m.t.links.new(tight.outputs[0], q.inputs["Strength"])
    glow = m.node("Math", {0: info.outputs["Alpha"], 1: .30}, operation="MULTIPLY")
    m.set("Emission Color", lit.outputs[2])
    m.set("Emission Strength", glow.outputs[0])
    m.set("Sheen Weight", .25)
    return m


def fibres(v):
    """Coordinates stretched along the muscle, so noise turns into fibres."""
    c = v - v.mean(0)
    _, s, r = np.linalg.svd(c[:: max(1, len(c) // 2000)], full_matrices=False)
    return c @ r.T * [14, 420, 420] + v[:1] * 97


class Belly:
    """What makes one muscle swell: how thick it is at each point, and how long it is from end to end."""

    def __init__(self, v, faces, tendon, sheet):

        tri = np.array([(f[0], f[i], f[i + 1]) for f in faces for i in range(1, len(f) - 1)])
        if np.einsum("ij,ij->i", v[tri[:, 0]], np.cross(v[tri[:, 1]], v[tri[:, 2]])).sum() < 0:
            tri = tri[:, ::-1]                                        # some pieces are inside out
        self.tri, n = tri, len(v)
        flat = np.concatenate([tri[:, [0, 1]], tri[:, [1, 2]], tri[:, [2, 0]]])
        a = scipy.sparse.coo_matrix((np.ones(len(flat) * 2), (np.r_[flat[:, 0], flat[:, 1]], np.r_[flat[:, 1], flat[:, 0]])), (n, n)).tocsr()
        a.data[:] = 1
        self.near = scipy.sparse.diags(1 / np.maximum(np.asarray(a.sum(1)).ravel(), 1)) @ a
        tree = mathutils.bvhtree.BVHTree.FromPolygons(v.tolist(), tri.tolist())
        nor, thick = self.normals(v), np.zeros(n)
        for i, (p, q) in enumerate(zip(v, nor)):
            hit = tree.ray_cast(p - q * 2e-4, -q, .08)
            thick[i] = hit[3] or 0
        meat = np.zeros(n)                                            # tendons keep their width
        count = np.zeros(n)
        for f, t in zip(faces, tendon):
            meat[list(f)] += not t
            count[list(f)] += 1
        w = np.minimum(thick, np.percentile(thick, 90)) * meat / np.maximum(count, 1)
        for _ in range(14):
            w = self.near @ w
        self.half = w / 2
        self.gain, self.draw = (5.0, .20) if sheet else (1.7, .42)    # thin sheets would hardly show it
        c = v - v.mean(0)
        s = c @ np.linalg.svd(c[:: max(1, n // 2000)], full_matrices=False)[2][0]
        self.slices = [np.flatnonzero((s >= a) & (s <= b)) for a, b in zip(np.percentile(s, [0, 3, 20, 40, 60, 80, 97]), np.percentile(s, [3, 12, 28, 48, 68, 88, 100]))]
        self.rest = self.length(v)
        self.s = np.clip((s - s.min()) / np.ptp(s), 0, 1)
        self.knots = np.array([self.s[i].mean() for i in self.slices])

    def normals(self, v):
        t = self.tri
        f = np.cross(v[t[:, 1]] - v[t[:, 0]], v[t[:, 2]] - v[t[:, 0]])
        n = np.stack([np.bincount(t.ravel(), np.repeat(f[:, k], 3), len(v)) for k in range(3)], 1)
        return n / np.maximum(np.linalg.norm(n, axis=1, keepdims=True), 1e-12)

    def length(self, v):
        c = np.array([v[i].mean(0) for i in self.slices])
        return np.linalg.norm(np.diff(c, axis=0), axis=1).sum()

    def swell(self, v, effort):
        """The same muscle fuller: more as it gets shorter, and more as it works harder."""
        short = np.clip(self.rest / self.length(v) - 1, -.25, .45)
        k = (1.1 * short + .42 * effort) * self.gain
        c = np.array([v[i].mean(0) for i in self.slices])
        run = np.gradient(c, self.knots, axis=0)
        run = np.stack([np.interp(self.s, self.knots, run[:, i]) for i in range(3)], 1)
        pull = np.sin(2 * np.pi * self.s) / (2 * np.pi) * self.draw * effort      # both ends of the belly draw in, the tendons follow
        out = self.normals(v)
        for _ in range(12):                                           # one smooth belly, not every fold on its own
            out = self.near @ out
        return v + out * (self.half * k)[:, None] + run * pull[:, None]


class Ecorche:
    shoes = True

    def __init__(self, clear=(), hide=None, only=None):
        """`clear` leaves a hand or foot open; `hide` cuts muscles away to show those below; `only="L"` keeps one arm."""
        self.only, self.bellies, self.pale, self.level = only, {}, {}, {}
        b = self.b = B.Body(muscle=.85, light=.6)
        B.prepare(b)
        self.parts, self.objects = atlas.load(b), {}
        mat, bone = muscle_mat(.55 if clear else .30), S.Mat("bone", BONE, .55)
        for k, x in self.parts.items():
            if HIDDEN.search(k) or hide and re.search(hide, k):
                continue
            if only and x["v"][:, 0].mean() * (1 if only == "L" else -1) < .24:
                continue
            keep = self.shown(x["v"], x["f"], clear)
            if not keep.any():
                continue
            faces = [f for f, q in zip(x["f"], keep) if q]
            used = np.unique(np.concatenate([np.asarray(f) for f in faces]))
            at = -np.ones(len(x["v"]), int)
            at[used] = range(len(used))
            v = x["v"][used]
            o = S.mesh(k, v, [[at[i] for i in f] for f in faces], mat if x["sys"] == "M" else bone, attrs=None)
            if x["sys"] == "M":
                a = o.data.attributes.new("fibre", "FLOAT_VECTOR", "POINT")
                a.data.foreach_set("vector", fibres(v).astype(np.float32).ravel())
                a = o.data.attributes.new("pale", "FLOAT", "FACE")
                a.data.foreach_set("value", x["tendon"][keep].astype(np.float32))
                self.pale[k] = x["tendon"][keep] > .5
            o.color = (*S.lin(MAIN)[:3], 0)
            self.objects[k] = o, Driven(b, v, x["w"][used])
            self.objects[k][1].sheet = bool(SHEETS.search(k))
        self.plain(clear)

    # where the plain skin starts: (point, direction out of the body)
    def cuts(self):
        h = self.b.head
        c = {"head": (np.array([0, -.02, .680]), unit([0, -.75, 1]))}
        for s in "LR":
            w, e = h[f"wrist.{s}"], h[f"lowerarm01.{s}"]
            c[f"hand.{s}"] = w - unit(w - e) * .004, unit(w - e)
            f = h[f"foot.{s}"]
            c[f"foot.{s}"] = f + [0, 0, .012], np.array([0, .12, -1.])
        return c

    def beyond(self, v, name):
        p, n = self.cuts()[name]
        d = (v - p) @ unit(n)
        if name[:4] in ("hand", "foot"):
            m = 1 if name[-1] == "L" else -1
            d = np.where((v[:, 0] * m > 0) & (np.linalg.norm(v - p, axis=1) < .32), d, -1)
        return d

    def ghost(self, s):
        """Glass skin over a hand whose bones and tendons show."""
        b = self.b
        d = self.beyond(b.v, f"hand.{s}")
        faces = [f for f in b.faces if d[f].min() > -.01]
        ids = np.unique([i for f in faces for i in f])
        at = {i: n for n, i in enumerate(ids)}
        m = S.Mat("glass", "#cdbfe0", .3)
        w = m.node("LayerWeight", {"Blend": .35})
        r = m.node("MapRange", {"Value": w.outputs["Facing"], "To Min": .06, "To Max": .75})
        a = m.node("Attribute")
        a.attribute_name = "fade"
        k = m.node("Math", {0: r.outputs[0], 1: a.outputs["Fac"]}, operation="MULTIPLY")
        m.set("Alpha", k.outputs[0])
        fade = np.clip((d[ids] + .005) / .035, 0, 1)                   # no hard edge at the wrist
        self.glass = getattr(self, "glass", []) + [(S.mesh("glass", b.v[ids], [[at[i] for i in f] for f in faces], m, sub=2, attrs={"fade": fade}), ids)]

    def shown(self, v, faces, clear):
        hide = np.zeros(len(v), bool)
        for k in self.cuts():
            if k not in clear:
                hide |= self.beyond(v, k) > .012
        return np.array([not hide[f].all() for f in faces])

    def plain(self, clear):
        self.skin = None
        self.eyes = []
        if self.only:
            return
        b = self.b
        d = np.max([self.beyond(b.v, k) for k in self.cuts() if k not in clear], 0)
        faces = [f for f in b.faces if d[f].max() > 0]
        self.used = np.unique([i for f in faces for i in f])
        at = -np.ones(len(b.v), int)
        at[self.used] = range(len(self.used))
        m = S.Mat("skin", SKIN, .62)
        a = m.node("Attribute")                                       # cut per pixel, so the edge is a clean line
        a.attribute_name = "cut"
        m.set("Alpha", m.node("Math", {0: a.outputs["Fac"], 1: 0}, operation="GREATER_THAN").outputs[0])
        self.skin = S.mesh("skin", b.v[self.used], [[at[i] for i in f] for f in faces], m, sub=2, attrs={"cut": d[self.used]})
        k = self.skin.modifiers.new("rim", "SOLIDIFY")
        k.thickness, k.offset = .004, -1
        for q in "lr":                                                # smooth closed eyes, like a shop dummy
            g = b.groups[f"helper-{q}-eye"]
            ids = np.unique([i for f in g for i in f])
            at = {i: n for n, i in enumerate(ids)}
            self.eyes.append((S.mesh("eye", b.v[ids], [[at[i] for i in f] for f in g], m, sub=1, attrs={"cut": np.ones(len(ids))}), b.v[ids], f"eye.{q.upper()}"))

    def work(self, main=(), help=(), stretch=()):
        """Say which muscle groups work. Returns their objects by group."""
        self.on, self.long = {}, set()
        for names, colour in ((help, HELP), (main, MAIN), (stretch, LONG)):
            for g in names:
                mine = group(g)
                for k, (o, _) in self.objects.items():
                    if mine(k):
                        o.color = (*S.lin(colour)[:3], 0)
                        if colour == LONG:
                            self.long.add(k)
                        self.on.setdefault(g, []).append(k)
                        if k not in self.bellies:
                            x, d = self.parts[k], self.objects[k][1]
                            self.bellies[k] = Belly(d.v, [tuple(p.vertices) for p in o.data.polygons], self.pale[k], d.sheet or bool(FLAT.search(k)))
        return self.on

    def heat(self, level):
        for g, names in self.on.items():
            x = level if np.isscalar(level) else level.get(g, 0)
            x = np.clip(x, 0, 1) ** 1.5                               # so the hardest moment stands out
            for k in names:
                self.level[k] = float(np.clip(x, 0, 1))
                o = self.objects[k][0]
                o.color = (*o.color[:3], float(x))
                o.update_tag()

    def batches(self):
        """All muscles that bend the same way as one body, which is far quicker than one by one."""
        if not hasattr(self, "_batches"):
            self._batches = []
            for blend, sheet in ((B.dqs, False), (straight, True)):
                names = [k for k, (_, d) in self.objects.items() if d.sheet == sheet]
                ds = [self.objects[k][1] for k in names]
                if ds:
                    d = Driven(self.b, np.concatenate([x.v for x in ds]), scipy.sparse.vstack([x.w for x in ds]).tocsr())
                    self._batches.append((names, d, np.cumsum([len(x.v) for x in ds])[:-1], blend))
        return self._batches

    def pose(self, p):
        v = B.skin(self.b, p)
        if self.skin:
            S.move(self.skin, v[self.used])
        for o, ids in getattr(self, "glass", []):
            S.move(o, v[ids])
        for o, rest, k in self.eyes:
            S.move(o, p.P[k] + (rest - self.b.head[k]) @ p.R[k].T)
        for names, d, ends, blend in self.batches():
            for k, part in zip(names, np.split(blend(d, p), ends)):
                if k in self.bellies:
                    part = self.bellies[k].swell(part, 0 if k in self.long else self.level.get(k, 0))   # a stretched muscle only thins
                S.move(self.objects[k][0], part)
        return v


def studio(at, floor, look, warm=1.):
    """A plain backdrop that fades from plum to near black, and three soft lights set around the camera."""
    d = unit((np.asarray(at) - look) * [1, 1, 0])
    side = np.cross(d, [0, 0, 1.])
    m = S.Mat("backdrop", "#2c1a3a", .95)
    t = np.linspace(0, 1, 40)
    prof = [(-6 + 9 * x, floor) for x in t[:20] * 2 * .9] + [(2.1 + 1.6 * np.sin(q), floor + 1.6 - 1.6 * np.cos(q)) for q in np.linspace(0, np.pi / 2, 20)] + [(3.7, floor + 7)]
    v = [np.asarray(at) * [1, 1, 0] + d * a + side * w + [0, 0, z] for a, z in prof for w in (-16, 16)]
    S.mesh("backdrop", v, [[2 * i, 2 * i + 1, 2 * i + 3, 2 * i + 2] for i in range(len(prof) - 1)], m).matrix_world = S.leaning()
    at = np.asarray(at, float)
    up = np.array([0, 0, 1.])
    S.lamp(at - d * 1.7 + side * 2.0 + up * 1.9, at, 1.3, 95 * warm, (1, .93, .88))
    S.lamp(at - d * 1.6 - side * 2.4 + up * .3, at, 1.6, 30, (.62, .52, 1))
    S.lamp(at + d * 1.5 - side * 1.3 + up * 1.8, at, .7, 70, (.80, .70, 1))
    S.lamp(at + d * 1.4 + side * 1.6 + up * 1.2, at, .6, 40, (1, .62, .5))
