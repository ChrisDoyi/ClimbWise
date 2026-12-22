"""Muscles for the climber: the Z-Anatomy atlas (CC BY-SA 4.0, from BodyParts3D CC BY-SA 2.1 JP) fitted to our body.

The atlas stands with its arms down. Each bone segment is mapped onto the matching segment of the body at rest,
muscles follow the bones they lie on, and the result is stored with the body's own skin weights so every pose
that moves the climber moves the muscles too.
"""
import os
import pickle
import re

import numpy as np
import scipy.sparse as sp
from scipy.interpolate import RBFInterpolator
from scipy.spatial import cKDTree

import body as B
from body import unit

HERE = os.environ.get("ATLAS", "/tmp/w/atlas")
ORD = {"1": "first", "2": "second", "3": "third", "4": "fourth", "5": "fifth"}
FACE = re.compile(r"Facial|Extra-ocular|Masticatory|tongue|soft palate|Pharyngeal|Laryngeal|Epicranius|cranium|[Tt]eeth|Cartilages of nose|auditory|Suprahyoid|Digastric|Mandible|Hyoid|perine|anal|Levator ani", re.I)


SKIP = re.compile(r"(?<!thoracolumbar )fascia\b(?!e lat)|bursa|sept(um|a)|sheath|Platysma|Diaphragm|coccygeus|Tensor tympani", re.I)


def near(a, b, k=.12):
    """Middle of the end of bone `a` that faces point `b`."""
    d = np.linalg.norm(a - b, axis=1)
    return a[d <= np.quantile(d, k)].mean(0)


def turn(axis, side):
    """Frame with y along the axis and x toward `side`."""
    y = unit(axis)
    x = unit(side - y * (side @ y))
    return np.stack([x, y, np.cross(x, y)], 1)


class Segment:
    """Maps one stretch of the atlas onto the body: lengths match, girth scales, twist spreads along it."""

    def __init__(self, a0, a1, aside, b0, b1, bside, girth=1., aside1=None, bside1=None):
        self.a0, self.b0 = a0, b0
        self.la, self.lb = np.linalg.norm(a1 - a0), np.linalg.norm(b1 - b0)
        self.fa, self.fb, self.girth = turn(a1 - a0, aside), turn(b1 - b0, bside), girth
        self.twist = 0
        if aside1 is not None:
            p, q = self.fa.T @ aside1, self.fb.T @ bside1
            t = np.arctan2(p[2], p[0]) - np.arctan2(q[2], q[0])      # about y, x toward -z
            self.twist = (t + np.pi) % (2 * np.pi) - np.pi

    def local(self, x):
        q = (x - self.a0) @ self.fa
        return q, q[:, 1] / self.la

    def __call__(self, x):
        q, u = self.local(x)
        q = q * [self.girth, self.lb / self.la, self.girth]
        t = self.twist * np.clip(u, 0, 1)
        c, s = np.cos(t), np.sin(t)
        q = np.stack([c * q[:, 0] + s * q[:, 2], q[:, 1], -s * q[:, 0] + c * q[:, 2]], 1)
        return self.b0 + q @ self.fb.T


class Fit:
    def __init__(self, body):
        self.b = body
        self.parts = pickle.load(open(f"{HERE}/all.pkl", "rb"))
        for x in self.parts.values():
            x["v"] = x["v"].astype(float)
        self.maps, self.bones = {}, {}
        for s in "LR":
            self.limbs(s)
        self.trunk()

    def bone(self, name, s=None):
        return self.parts[name + ("." + s.lower() if s else "")]["v"]

    def limbs(self, s):
        bone, h, t = self.bone, self.b.head, self.b.tail
        m = 1 if s == "L" else -1
        J = self.joint = getattr(self, "joint", {})
        hum = bone("Humerus", s)
        top = hum[hum[:, 2] > hum[:, 2].max() - .035]
        sho = top[top[:, 0] * m < np.quantile(top[:, 0] * m, .6)].mean(0)
        low = hum[hum[:, 2] < hum[:, 2].min() + .030]
        elb = low.mean(0) + [0, 0, .004]
        hinge = low[np.argmax(low[:, 0] * m - low[:, 1] * .3)] - low[np.argmin(low[:, 0] * m - low[:, 1] * .3)]
        wri = bone("Lunate bone", s).mean(0)
        J["sho", s], J["elb", s], J["wri", s] = sho, elb, wri
        mcp = {f: near(bone(f"Proximal phalanx of {ORD[f]} finger of hand", s), wri) for f in "12345"}
        across = mcp["2"] - mcp["5"]
        b_sho, b_elb, b_wri = h[f"upperarm01.{s}"], h[f"lowerarm01.{s}"], h[f"wrist.{s}"]
        b_mcp = {f: h[f"finger{f}-{2 if f == '1' else 1}.{s}"] for f in "12345"}
        b_across = b_mcp["2"] - b_mcp["5"]
        b_hinge = -m * unit(np.cross(b_elb - b_sho, b_wri - b_elb))
        if b_hinge[0] * m < 0:
            b_hinge = -b_hinge
        self.maps[f"humerus.{s}"] = Segment(sho, elb, hinge, b_sho, b_elb, b_hinge)
        self.maps[f"forearm.{s}"] = Segment(elb, wri, hinge, b_elb, b_wri, b_hinge, 1, across, b_across)
        self.bones[f"humerus.{s}"] = hum
        self.bones[f"forearm.{s}"] = np.concatenate([bone("Radius", s), bone("Ulna", s)])
        carp = np.concatenate([bone(k, s) for k in ("Lunate bone", "Scaphoid bone", "Triquetrum bone", "Pisiform bone", "Capitate bone", "Hamate bone", "Trapezium bone", "Trapezoid bone")])
        self.maps[f"palm.{s}"] = Segment(wri, mcp["3"], across, b_wri, b_mcp["3"], b_across)
        self.bones[f"palm.{s}"] = carp
        for f in "12345":
            names = [f"{ORD[f].capitalize()} metacarpal bone"] + [f"{k} phalanx of {ORD[f]} finger of hand" for k in (("Proximal", "Distal") if f == "1" else ("Proximal", "Middle", "Distal"))]
            bs = [bone(n, s) for n in names]
            pts = [near(bs[0], wri)] + [near(bs[i], bs[i - 1].mean(0)) for i in range(1, len(bs))]
            tip = bs[-1][np.argsort(-np.linalg.norm(bs[-1] - pts[-1], axis=1))[:8]].mean(0)
            pts.append(tip)
            if f == "1":
                bp = [h[f"finger1-{j}.{s}"] for j in "123"] + [t[f"finger1-3.{s}"]]
                sa, sb = np.cross(mcp["2"] - wri, across), np.cross(b_mcp["2"] - b_wri, b_across)
            else:
                i = list("2345").index(f) + 1
                bp = [h[f"metacarpal{i}.{s}"] + (b_mcp[f] - h[f"metacarpal{i}.{s}"]) * .12] + [h[f"finger{f}-{j}.{s}"] for j in "123"] + [t[f"finger{f}-3.{s}"]]
                sa, sb = across, b_across
            bp[-1] = bp[-1] + (bp[-2] - bp[-1]) * .12
            for j, b in enumerate(bs):
                self.maps[f"f{f}{j}.{s}"] = Segment(pts[j], pts[j + 1], sa, bp[j], bp[j + 1], sb)
                self.bones[f"f{f}{j}.{s}"] = b
        fem = bone("Femur", s)
        top = fem[fem[:, 2] > fem[:, 2].max() - .06]
        hip = top[top[:, 0] * m < (top[:, 0] * m).min() + .035].mean(0)
        low = fem[fem[:, 2] < fem[:, 2].min() + .035]
        kne = low.mean(0) + [0, 0, -.006]
        tal = bone("Talus", s)
        ank = tal[tal[:, 2] > tal[:, 2].max() - .012].mean(0) + [0, 0, -.008]
        J["hip", s], J["kne", s], J["ank", s] = hip, kne, ank
        toe = near(bone("Distal phalanx of second finger of foot", s), ank) * [1, 1, 0] + [0, 0, .010]
        side = np.array([m, 0, 0.])
        b_hip, b_kne, b_ank = h[f"upperleg01.{s}"], h[f"lowerleg01.{s}"], h[f"foot.{s}"]
        b_toe = h[f"toe2-2.{s}"] * [1, 1, 0] + [0, 0, self.b.v[self.b.has][:, 2].min() + .012]
        self.maps[f"femur.{s}"] = Segment(hip, kne, side, b_hip, b_kne, side)
        self.maps[f"shank.{s}"] = Segment(kne, ank, side, b_kne, b_ank, side)
        self.maps[f"foot.{s}"] = Segment(ank, toe, side, b_ank, b_toe, side)
        self.bones[f"femur.{s}"] = np.concatenate([fem, bone("Patella", s)])
        self.bones[f"shank.{s}"] = np.concatenate([bone("Tibia", s), bone("Fibula", s)])
        self.bones[f"foot.{s}"] = np.concatenate([x["v"] for k, x in self.parts.items() if x["sys"] == "S" and k.endswith("." + s.lower()) and re.search(r"of foot|etatarsal|Talus|Calcaneus|cuneiform bone|Cuboid|Navicular", k)])

    def trunk(self):
        """The trunk, shoulder blades and head bend onto the body through matching points."""
        J, h, bone = self.joint, self.b.head, self.bone
        hm = (J["hip", "L"] + J["hip", "R"]) / 2
        a, b = [], []

        def pair(p, q):
            a.append(p), b.append(q)
        for s in "LR":
            pair(J["hip", s], h[f"upperleg01.{s}"])
            pair(J["sho", s], h[f"upperarm01.{s}"])
            c = bone("Clavicle", s)
            pair(near(c, np.array([0, -.1, c[:, 2].mean()])), h[f"clavicle.{s}"])
        skull = bone("Occipital bone")
        pair(bone("Vertebra C7").mean(0) * [0, 1, 1], h["neck01"] + [0, .012, -.012])
        pair(bone("Atlas (C1)").mean(0) * [0, 1, 1], h["head"] + [0, .010, -.004])
        top = np.concatenate([bone("Parietal bone", s) for s in "LR"])
        v = self.b.v[self.b.has]
        pair(np.array([0, top[:, 1].mean(), top[:, 2].max()]), np.array([0, h["head"][1] + .01, v[:, 2].max() - .008]))
        pair(bone("Vertebra L3").mean(0) * [0, 1, 1], h["spine04"] + [0, .012, .01])
        self.pairs = np.array(a), np.array(b)
        self.warp = RBFInterpolator(*self.pairs, kernel="linear", degree=1, smoothing=0)
        self.maps["trunk"] = self.warp
        names = [k for k, x in self.parts.items() if x["sys"] == "S" and re.search(r"[Rr]ib\.|[Cc]ostal cart|Vertebra|Sacrum|Coccyx|sternum|Hip bone|Clavicle|Scapula|Xiphoid|Atlas|Axis|Occipital|Temporal|Parietal", k)]
        self.bones["trunk"] = np.concatenate([self.parts[k]["v"] for k in names])

    def region(self, name, part):
        """Which segments this piece may follow."""
        where = " ".join(part["par"]) + " " + name
        s = name[-1].upper() if name[-2:] in (".l", ".r") else "L"
        hand = [f"palm.{s}"] + [k for k in self.maps if re.match(rf"f\d\d\.{s}$", k)]
        if part["sys"] == "S":
            for k in self.maps:
                if k != "trunk" and k.endswith(s) and name[-2:] in (".l", ".r"):
                    v = self.bones[k]
                    if len(v) and np.abs(v[:1] - 0).size and any(np.array_equal(v[i:i + 3], part["v"][:3]) for i in self.starts(k, part)):
                        return [k]
            return ["trunk"]
        if re.search(r"etinaculum of ankle|ibular retinaculum|Plantar apon|metatarsal lig", name):
            return [f"shank.{s}", f"foot.{s}"]
        if re.search(r"etinaculum of wrist|Palmar apon|metacarpal lig", name):
            return hand + [f"forearm.{s}"]
        if re.search(r"foot|of leg|hallucis|Calcaneal", where):
            return [f"femur.{s}", f"shank.{s}", f"foot.{s}"]
        if re.search(r"thigh|gluteal|Iliopsoas|Iliotibial|Obturator|gemellus|piriformis|quadratus femoris", where, re.I):
            return ["trunk", f"femur.{s}", f"shank.{s}"]
        if re.search(r"of hand", where):
            return hand + [f"forearm.{s}"]
        if re.search(r"forearm|Common (flexor|extensor)", where):
            return [f"humerus.{s}", f"forearm.{s}"] + hand
        if re.search(r"of arm|[Bb]iceps brachii|[Tt]riceps brachii|Brachialis|Coracobrach", where):
            return ["trunk", f"humerus.{s}", f"forearm.{s}"]
        if re.search(r"[Dd]eltoid|[Pp]ectoral|[Ll]atissimus|[Tt]eres|spinatus|[Ss]ubscap|[Rr]otator|humeral", where):
            return ["trunk", f"humerus.{s}"]
        return ["trunk"]

    def starts(self, key, part):
        t = cKDTree(self.bones[key])
        d, i = t.query(part["v"][0])
        return [i] if d < 1e-9 else []

    def run(self):
        """Every piece on the resting body, with skin weights."""
        body = self.b
        trees = {k: cKDTree(v) for k, v in self.bones.items()}
        used = np.unique([i for f in body.faces for i in f])
        skin = cKDTree(body.v[used])
        W = body.w.tocsr()[used]
        out = {}
        for name, x in self.parts.items():
            if (FACE.search(" ".join(x["par"]) + " " + name) and "Sternocleido" not in name) or (SKIP.search(name) and x["sys"] == "M"):
                continue
            v, keys = x["v"], self.region(name, x)
            a = self.edges(len(v), x["f"])
            if len(keys) == 1:
                y = self.maps[keys[0]](v)
            else:
                d = np.stack([trees[k].query(v)[0] for k in keys], 1)
                w = 1 / (d + .003) ** 3
                w /= w.sum(1, keepdims=True)
                for _ in range(25):
                    w = .5 * w + .5 * (a @ w)
                y = sum(w[:, i:i + 1] * self.maps[k](v) for i, k in enumerate(keys))
            out[name] = dict(v=y, f=x["f"], par=x["par"], sys=x["sys"], a=a, tendon=self.tendon(x))
        self.tuck(out, skin, used)
        for name, x in out.items():
            y, a = x["v"], x["a"]
            d, i = skin.query(y, k=16)
            g = np.exp(-(d - d[:, :1]) / .012)
            g /= g.sum(1, keepdims=True)
            n = len(y)
            sw = sp.csr_matrix((g.ravel(), (np.repeat(np.arange(n), 16), i.ravel())), (n, len(used))) @ W
            for _ in range(6):
                sw = .5 * sw + .5 * (a @ sw)
            x["w"] = sw.tocsr()
        return out

    @staticmethod
    def tendon(x):
        pale = np.array([bool(re.search("Tendon|Cartilage|Ligament|Aponeur", m)) for m in x["mats"]] or [False])
        return pale[np.clip(x["mi"], 0, len(pale) - 1)]

    def tuck(self, out, skin, used, depth=.004):
        """Press the muscles in where they would stand proud of the skin, deeper layers less, so they stay in order."""
        body = self.b
        n = B.normals(body, body.v)[used]
        push = np.zeros(len(used))
        where = {}
        for name, x in out.items():
            d, i = skin.query(x["v"], k=4)
            g = 1 / (d + .002)
            g /= g.sum(1, keepdims=True)
            h = (((x["v"][:, None] - body.v[used][i]) * n[i]).sum(2) * g).sum(1)
            where[name] = i, g, h
            np.maximum.at(push, i[:, 0], np.clip(h + depth, 0, .03))
        a = body.adj[used][:, used]
        d = np.asarray(a.sum(1)).ravel()
        a = sp.diags(1 / np.where(d > 0, d, 1)) @ a
        for _ in range(4):
            push = np.maximum(push, a @ push * .97)
        for _ in range(10):
            push = .5 * push + .5 * (a @ push)
        for name, x in out.items():
            i, g, h = where[name]
            fade = np.exp(-np.clip(-h, 0, None) / .025)[:, None]
            x["v"] = x["v"] - (n[i] * (push[i] * g)[:, :, None]).sum(1) * fade

    @staticmethod
    def edges(n, faces):
        r, c = [], []
        for f in faces:
            for p, q in zip(f, f[1:] + f[:1]):
                r += [p, q]
                c += [q, p]
        a = sp.csr_matrix((np.ones(len(r)), (r, c)), (n, n))
        a.data[:] = 1
        d = np.asarray(a.sum(1)).ravel()
        return (sp.diags(1 / np.where(d > 0, d, 1)) @ a + sp.diags((d == 0) * 1.)).tocsr()


def load(body, path="/tmp/w/atlas/fit.pkl"):
    if os.path.exists(path):
        return pickle.load(open(path, "rb"))
    out = Fit(body).run()
    pickle.dump(out, open(path, "wb"))
    return out
