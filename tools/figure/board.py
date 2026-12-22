"""Fingerboard, bar and pinch block exercises. The bar and board moves share the wall and gear of moves.py."""
import numpy as np

import scene as S
from body import axis_rot, unit
from home import ANKLE, DOWN, FWD, Home, out
from moves import SIDES, HalfCrimpHang, Move, PullUp, ease, mix, straighten, upto


class FeetOnHang(HalfCrimpHang):
    """Fingers take more and more of the weight while the toes stay on the floor to help."""
    last = 36
    play = [0] * 6 + upto(0, 36) + [36] * 20 + upto(36, 0)
    views = {"main": ((2.3, 3.0, .75), (0, .07, .52), 46, (600, 800))}

    def pose(self, t):
        c = self.c
        on = ease(t, 0, 1.0)
        sit = ease(t, .4, 1.8)
        straighten(lambda z: self.body(z, on, 0, 0), .9985 - .0045 * on, .1, .6)
        if not hasattr(self, "floor0"):
            self.floor0 = self.floor
        gaps = []
        for s, m in SIDES:
            hip = c.p.P[f"upperleg01.{s}"]
            ang = np.radians(mix(10, 52, sit))                       # heels peel up as the weight leaves the feet
            toe = np.array([m * .11, .02 + .05 * sit, self.floor + .018])
            back = np.array([0, .135 * np.cos(ang), .135 * np.sin(ang) + .075 * np.cos(ang)]) + [0, .070 * np.sin(ang) * .6, 0]
            gaps.append(c.leg(s, toe + back, hip + [m * .35, -1, -.2], toes=[m * .15, -np.cos(ang), -np.sin(ang)], sole=[0, np.sin(ang), -np.cos(ang)]))
        return gaps


class Shrug(PullUp):
    """Straight arms the whole time: only the shoulder blades slide down and up."""
    last = 22
    play = [0] * 8 + upto(0, 22) + [22] * 10 + upto(22, 0)
    views = {"main": ((1.15, 3.2, 1.45), (0, .06, 1.13), 62, (600, 800))}

    def pose(self, t):
        c = self.c
        on = 1.55 * ease(t, .05, 1.05)
        z = straighten(lambda z: self.body(z, on, 0), .998, .1, .7)
        self.body(z, on, 0)
        gaps = [c.gap]
        for s, m in SIDES:
            hip = c.p.P[f"upperleg01.{s}"]
            gaps.append(c.leg(s, hip + [m * -.045, -.10, -.745], hip + [m * .1, -1, -.3], toes=[m * .08, -.62, -.8], sole=[0, .8, -.62]))
        return gaps


GRIPS = {
    # knuckle, middle joint, end joint for index, middle, ring, little finger
    "open": [[8, 46, 32], [2, 62, 34], [6, 54, 32], [22, 22, 26]],
    "front3": [[8, 46, 32], [2, 62, 34], [6, 54, 32], [62, 78, 40]],
    "front2": [[8, 46, 32], [2, 62, 34], [58, 80, 42], [66, 82, 42]],
    "middle2": [[56, 70, 38], [2, 62, 34], [6, 54, 32], [64, 80, 42]],
    "half": None,
}


class Grip(Home):
    """One hand on the edge while the camera swings from the side to the front, to show each joint."""
    shoes = True
    kind = "open"
    last = 26
    play = [0] * 6 + upto(0, 26) + [26] * 6 + upto(26, 0)
    cam, at, lens, size = (0, 0, 0), (.195, -.035, 1.585), 50, (600, 600)
    EDGE = HalfCrimpHang.EDGE

    def set(self):
        HalfCrimpHang.set(self)
        self.done = False
        self.eye = S.camera((1, 1, 1), self.at, 50)

    def pose(self, t):
        c = self.c
        if not self.done:
            straighten(self.body, .994, .1, .7)
            for s, m in SIDES:
                hip = c.p.P[f"upperleg01.{s}"]
                c.leg(s, hip + [0, .27, -.755], hip + [m * .15, -1, -.6], toes=[m * .12, -.55, -.85], sole=[0, .85, -.55])
            self.done = True
        u = ease(t, 0, self.last / 20)
        a = np.radians(mix(-60, 8, u))
        e = np.radians(mix(8, 24, u))
        o = np.array(self.at) + .62 * np.array([np.sin(a) * np.cos(e), np.cos(a) * np.cos(e), np.sin(e)])
        import bpy
        eye = bpy.context.scene.camera
        eye.location = o
        eye.data.lens = 62
        S.aim(eye, self.at)
        return [c.gap]

    def body(self, z):
        c = self.c
        c.start((0, .185, z), pitch=4)
        c.spine(bend=6, neck=-6, nod=-2)
        for s, m in SIDES:
            c.shoulder(s, lift=14, forward=1, cup=28)
            if self.kind == "half":
                c.crimp(s)
            else:
                self.drape(s)
            c.reach(s, [.02 * m, mix(-.10, .03, self.kind == "half"), 1], [0, -1, 0], [m * .75, .28, .9],
                    contact=lambda p, s=s: p.tail(f"finger3-3.{s}"), point=[m * .195, -.066, self.EDGE + .0065])
        return c.extent

    def drape(self, s):
        """Open hand: the working fingertips meet on one line, the others fold away."""
        c = self.c
        if s in c.crimps:
            c.p.loc.update(c.crimps[s])
            return
        from scipy.optimize import least_squares
        H, b, rows = c.hand[s], c.b, GRIPS[self.kind]

        def tip(f, a):
            v, turn = np.zeros(2), 0
            at = b.head[f"finger{f}-1.{s}"] - b.head[f"finger3-1.{s}"]
            v += [at @ H["along"], at @ H["palm"]]
            for j, x in zip("123", a):
                k = f"finger{f}-{j}.{s}"
                turn += np.radians(x)
                v += np.linalg.norm(b.tail[k] - b.head[k]) * np.array([np.cos(turn), np.sin(turn)])
            return v
        goal = tip("3", rows[1])
        curls = []
        for f, row in zip("2345", rows):
            if row[0] > 50:
                curls.append(row)
                continue
            r = least_squares(lambda q: np.r_[(tip(f, [q[0], q[1], row[2]]) - goal) * 1000, (q - row[:2]) * .05], row[:2], bounds=([-25, 0], [70, 100]))
            curls.append([*r.x, row[2]])
        c.fingers(s, curls, thumb=(0, 0, 0))
        c.p.solve()
        c.tuck_thumb(s)
        c.crimps[s] = {k: r for k, r in c.p.loc.items() if k.startswith("finger") and k.endswith(s)}


class GripHalf(Grip):
    kind = "half"


class GripOpen(Grip):
    kind = "open"


class GripFront3(Grip):
    kind = "front3"


class GripFront2(Grip):
    kind = "front2"


class GripMiddle2(Grip):
    kind = "middle2"


class OpenHang(HalfCrimpHang):
    """The hang of moves.py on a draped hand."""
    kind = "open"
    drape = Grip.drape

    def body(self, z, on, up, breath):
        c = self.c
        c.start((0, .205 - .02 * up, z), pitch=1 + 3 * up)
        c.spine(bend=3 + 3 * up + .4 * breath, neck=-6, nod=-3 + 1 * on)
        for s, m in SIDES:
            c.shoulder(s, lift=27 - 13 * on + .3 * breath, forward=5 - 4 * on, cup=32 - 4 * on)
            self.drape(s)
            c.reach(s, [.02 * m, -.10, 1], [0, -1, 0], [m * .75, .28, .9], contact=lambda p, s=s: p.tail(f"finger3-3.{s}"), point=[m * .195, -.066, self.EDGE + .0065])
        return c.extent


class Front3Hang(OpenHang):
    kind = "front3"


class Front2Hang(OpenHang):
    kind = "front2"


class Middle2Hang(OpenHang):
    kind = "middle2"


class Pinch(Home):
    """Squeeze the block, then stand up with a straight arm and level shoulders."""
    mat = False
    cam, at, lens = (2.3, -2.5, 1.0), (.10, -.04, .76), 47
    detail = ((1.0, -.75, .95), (.285, -.06, .78), 60)
    last, hold = 26, 20

    def extra(self):
        w = S.wood()
        self.block = S.rounded("block", (.055, .150, .070), (0, 0, 0), w, .006)
        iron = S.Mat("iron", "#2a2430", .42, Metallic=.6)
        self.pin = S.tube("pin", [[0, 0, z] for z in np.linspace(-.335, -.03, 6)], .009, iron)
        self.plates = []
        for z, r, d, c in ((-.315, .10, .030, S.CORAL), (-.282, .10, .030, S.CORAL), (-.252, .075, .022, S.TEAL)):
            self.plates.append((S.drum("plate", r, d, S.Mat("plate", c, .6)), z))

    def go(self, u, t):
        c = self.c
        lean = mix(.80, .02, u)
        self.hips((mix(.02, 0, u), mix(.17, 0, u), mix(.725, .925, u)), [0, -lean, 1], bend=mix(6, 1, u), neck=mix(-8, 0, u), nod=mix(4, 4, u))
        self.at_ = np.array([.285, mix(-.20, -.055, u), mix(.375, .735, u)])
        self.feet([(.13, 0), (-.13, 0)], [out(m, .3, -1.2, .4) for _, m in SIDES], [out(m, .2, -1, 0) for _, m in SIDES])
        c.shoulder("L", lift=mix(-2, 1, u), forward=mix(8, 0, u))
        c.fingers("L", [58, 12, 6], spread=0, thumb=(62, 6, 6))
        c.p.solve()
        # block sits between thumb pad and finger pads, palm facing the leg
        self.arm("L", self.at_ + [.012, .028, .150], [0, -.10, -1], [-1, .12, 0], [.8, .55, 1.0])
        c.shoulder("R")
        self.relax("R")
        c.p.solve()
        sho = c.p.P["upperarm01.R"]
        self.arm("R", sho + unit([-.12, mix(-.10, .0, u), -1]) * .500, [0, -.1, -1], [1, 0, 0], sho + [-.5, .7, -.3])

    def after(self):
        p = self.c.p
        tips = np.mean([p.tail(f"finger{f}-3.L") for f in "2345"], 0)
        th = p.tail("finger1-3.L")
        x = unit((tips - th) * [1, 1, 0])
        r = np.stack([x, np.cross([0, 0, 1.], x), [0, 0, 1.]], 1)
        mid = (tips + th) / 2 + np.array([0, 0, -.010])
        S.place(self.block, mid, r)
        S.place(self.pin, mid)
        up = np.array([[0, 0, 1.], [0, 1, 0], [-1, 0, 0]])
        for o, z in self.plates:
            S.place(o, mid + [0, 0, z], up)
        self.report = np.linalg.norm(tips - th), mid
