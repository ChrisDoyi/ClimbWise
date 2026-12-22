"""Floor and home exercises. z = 0 is the ground and the climber faces -y."""
import numpy as np
from scipy.spatial.transform import Rotation, Slerp

import scene as S
from body import axis_rot, unit
from moves import SIDES, Move, ease, mix, upto

UP, DOWN, FWD, BACK = np.eye(3)[2], -np.eye(3)[2], np.array([0, -1., 0]), np.array([0, 1., 0])
STAND = .8187                                        # root height when standing bare-foot
ANKLE = .072


def out(m, x, y, z):
    """A direction given for the left side, mirrored for the right."""
    return np.array([m * x, y, z], float)


class Home(Move):
    shoes = False
    size = (600, 800)
    cam, at, lens = (2.4, -2.6, 1.3), (0, 0, .85), 50
    mat = True
    detail = None
    last = 30
    hold = 10                                        # frames to rest at the far end of the movement

    @classmethod
    def prepare(cls):
        cls.views = {"main": (cls.cam, cls.at, cls.lens, cls.size)}
        if cls.detail:
            cls.views["detail"] = (*cls.detail, (400, 400))
        if "play" not in cls.__dict__:
            cls.play = [0] * 6 + upto(0, cls.last) + [cls.last] * cls.hold + upto(cls.last, 0)

    def set(self):
        self.thumbs = {}
        c, a = np.array(self.cam, float), np.array(self.at, float)
        d = unit((a - c) * [1, 1, 0])
        yaw = np.degrees(np.arctan2(-d[0], d[1])) + 180 + 12      # the wall stands behind, turned a little
        S.wall(-1.15, yaw=yaw)
        S.rubber_floor(0)
        if self.mat:
            m = S.Mat("mat", "#1a8f83", .8)
            n = m.node("TexNoise", {"Vector": m.node("TexCoord").outputs["Object"], "Scale": 160})
            m.bump(n.outputs["Fac"], .25, .001)
            S.rounded("mat", (*self.matsize(), .008), (0, self.matat, .004), m, .004)
        side = np.cross(d, UP)
        S.lamp(a - d * 2.0 + side * 1.6 + UP * 2.0, a, 1.1, 120, (1, .86, .70))
        S.lamp(a - d * .9 - side * 2.4 + UP * .8, a, 1.0, 70, (.45, .33, 1))
        S.lamp(a + d * .7 + side * .5 + UP * 2.4, a, .8, 40, (1, .55, .42))
        self.extra()

    matat = 0
    ground = .008                                    # top of the mat

    def matsize(self):
        return .72, 1.9

    def extra(self):
        pass

    # ---- building blocks
    def feet(self, spots, knees, toes, heel=(0, 0), press=()):
        """Flat feet on the ground. `heel` lifts the heels, in degrees, rolling onto the ball."""
        c = self.c
        g = self.ground if self.mat else 0
        for (s, m), spot, knee, toe, h in zip(SIDES, spots, knees, toes, heel):
            toe = unit(np.asarray(toe, float) * [1, 1, 0])
            side = np.cross(toe, UP)
            r = axis_rot(side, -h)                                 # heel up: toes stay, foot tips forward
            ball = np.array([spot[0], spot[1], g]) + toe * .135
            ankle = ball + r @ (-toe * .135 + UP * ANKLE) + UP * .012 * np.sin(np.radians(h))
            self.gap(c.leg(s, ankle, knee, r @ toe, r @ DOWN, toe_bend=h * .95))

    def palm(self, s, spot, along, elbow, flat=.026, spread=4):
        """A flat hand on the ground, fingers pointing `along`; `spot` is under the heel of the hand."""
        c = self.c
        c.fingers(s, [2, 6, 4], spread=spread, thumb=(0, 8, 6))
        g = self.ground if self.mat else 0
        c.reach(s, along, DOWN, elbow, wrist=[spot[0], spot[1], g + flat])
        self.gap(c.gap)

    def gap(self, g):
        self.gaps.append(g)

    def relax(self, s):
        self.c.fingers(s, [22, 28, 16], spread=2, thumb=(8, 4, 12))

    def pose(self, t):
        self.gaps = []
        self.go(ease(t, 0, self.last / 20), t)
        return self.gaps

    def hips(self, at, up=UP, left=None, bend=0, **spine):
        """Put the middle of the hips at `at` with the trunk pointing `up`. `left` is where the left side faces."""
        h = self.f.b.head
        up = unit(up)
        left = np.array([1., 0, 0]) if left is None else np.asarray(left, float)
        left = unit(left - up * (left @ up))
        r = np.stack([left, np.cross(up, left), up], 1)
        mid = (h["upperleg01.L"] + h["upperleg01.R"]) / 2
        c = self.c
        c.start(np.asarray(at, float) - h["root"] - r @ (mid - h["root"]))
        c.p.root_rot = r
        c.spine(bend=bend, **spine)
        c.p.solve()

    def arm(self, s, wrist, along, palm, elbow):
        self.c.reach(s, along, palm, elbow, wrist=wrist)
        self.gap(self.c.gap)

    def leg(self, s, ankle, knee, toes, sole, toe_bend=0):
        self.gap(self.c.leg(s, ankle, knee, toes, sole, toe_bend))

    def tiptoe(self, s, ball, knee, lean=.05, face=FWD):
        """Up on the toes with the heel high: push-ups, planks, a back foot."""
        g = self.ground if self.mat else 0
        face = unit(face)
        d = unit(DOWN * .135 + face * lean)
        self.leg(s, np.array([ball[0], ball[1], g + .012]) - d * .150, knee, d, unit(-face * .135 + DOWN * lean), toe_bend=np.degrees(np.arctan2(.135, lean)) * .9)

    def on_hips(self, s, m):
        """Hand resting on the hip bone."""
        c = self.c
        c.fingers(s, [30, 35, 20], spread=2, thumb=(0, 20, 10))
        r = c.p.root_rot
        hip = c.p.P[f"upperleg01.{s}"]
        self.arm(s, hip + r @ out(m, .098, .035, .115), r @ out(m, -.12, -.85, -.5), r @ out(m, -1, .1, -.2), hip + r @ out(m, .7, .45, .3))

    def fist(self, s, curl=(68, 92, 55)):
        c = self.c
        c.fingers(s, curl, spread=-3)
        c.p.loc.update(self.fist_thumb(s, curl))

    def fist_thumb(self, s, curl=(68, 92, 55)):
        """The thumb laid across the closed fingers, worked out once."""
        if s not in self.thumbs:
            c = self.c
            keep = dict(c.p.loc)
            c.fingers(s, curl, spread=-3)
            c.p.solve()
            H, r = c.hand[s], c.p.R[f"wrist.{s}"]
            k = [f"finger{f}-2.{s}" for f in "23"]
            mid = np.mean([(c.p.P[x] + c.p.tail(x)) / 2 for x in k], 0) - r @ H["palm"] * .012
            self.thumbs[s] = c.wrap_thumb(s, r @ H["across"], mid, .029, r @ H["palm"])
            c.p.loc.clear()
            c.p.loc.update(keep)
        return self.thumbs[s]

    def grip(self, s):
        """Middle of a closed fist, and the direction of a handle through it."""
        p = self.c.p
        r = p.R[f"wrist.{s}"]
        H = self.c.hand[s]
        return p.P[f"finger3-1.{s}"] + r @ (H["palm"] * .030 - H["along"] * .004), r @ H["across"]


def steel():
    return S.Mat("iron", "#2a2430", .42, Metallic=.6)


class Dumbbell:
    def __init__(self, size=.045, length=.15, color=S.CORAL):
        a = np.linspace(-length / 2, length / 2, 4)
        self.parts = [S.tube("handle", [[x, 0, 0] for x in a], .013, steel())]
        m = S.Mat("bell", color, .6)
        self.parts += [S.drum("bell", size, .045, m), S.drum("bell", size, .045, m)]
        self.d = length / 2

    def put(self, at, axis, ends=(1, 1)):
        x = unit(axis)
        y = unit(np.cross(x, [.3, .2, 1]))
        r = np.stack([x, y, np.cross(x, y)], 1)
        S.place(self.parts[0], at, r)
        for o, k in zip(self.parts[1:], (-1, 1)):
            S.place(o, at + x * k * self.d, r)


# ---------------------------------------------------------------- strength

class PushUp(Home):
    """Hands under the shoulders, body one straight line, elbows about 45 degrees from the ribs."""
    cam, at, lens, size = (2.9, -1.5, .95), (0, -.02, .34), 47, (800, 600)
    last, hold = 24, 4

    def matsize(self):
        return .8, 2.1

    def go(self, u, t):
        phi = np.radians(18.5 - 13.5 * u)
        d = np.array([0, -np.cos(phi), np.sin(phi)])
        toe = np.array([0, .86, .155])
        self.hips(toe + d * .768, d, bend=-2, neck=-4, nod=-4)
        for s, m in SIDES:
            self.c.shoulder(s, lift=0, forward=12 - 14 * u, cup=0)
            self.palm(s, (m * .25, -.31), out(m, .10, -1, 0), out(m, .75, .15, .5))
            self.tiptoe(s, (m * .08, .90), out(m, .1, .3, -1))


class PikePushUp(Home):
    """Hips high, head travels down and forward to make a triangle with the hands."""
    cam, at, lens, size = (3.0, -1.1, 1.0), (0, -.05, .45), 44, (800, 600)
    last, hold = 26, 4

    def matsize(self):
        return .8, 2.0

    def go(self, u, t):
        a = np.radians(mix(142, 128, u))
        self.hips(mix([0, .04, .845], [0, -.07, .72], u), [0, -np.sin(a), np.cos(a)], bend=-2, neck=6, nod=10)
        for s, m in SIDES:
            self.c.shoulder(s, lift=mix(24, 10, u), forward=4, cup=mix(26, 12, u))
            self.palm(s, (m * .25, -.56), out(m, .08, -1, 0), out(m, .7, .5, .1))
            self.tiptoe(s, (m * .09, .475), out(m, .1, -1, .2), lean=.07)


class PullApart(Home):
    """Arms straight, shoulders down, squeeze the shoulder blades and open the band to the chest."""
    cam, at, lens = (1.5, -3.0, 1.45), (0, -.05, .98), 56
    mat = False
    last, hold = 24, 6

    def extra(self):
        self.band = S.Mat("band", S.YELLOW, .5)
        self.o = None

    def go(self, u, t):
        self.hips((0, 0, .925), bend=-2 * u)
        sh = 1.36
        a = np.radians(mix(14, 84, u))
        for s, m in SIDES:
            self.c.shoulder(s, lift=2, forward=mix(12, -14, u), cup=2)
            self.fist(s)
            d = out(m, np.sin(a), -np.cos(a), -.04)
            self.c.p.solve()
            sho = self.c.p.P[f"upperarm01.{s}"]
            self.arm(s, sho + unit(d) * .515, d, DOWN, sho + out(m, .4, .3, -.8))
        self.feet([(.12, 0), (-.12, 0)], [out(m, .2, -1, .5) for _, m in SIDES], [out(m, .2, -1, 0) for _, m in SIDES])

    def after(self):
        (a, da), (b, db) = self.grip("L"), self.grip("R")
        w = np.linspace(0, 1, 24)[:, None]
        pts = a * (1 - w) + b * w
        pts = np.concatenate([[a + unit(a - b) * .05], pts, [b + unit(b - a) * .05]])
        v, f = S.tube_shape(pts, .007)
        if self.o is None:
            self.o = S.mesh("band", v, f, self.band)
        S.move(self.o, v)


class Hollow(Home):
    """Lower back pressed down, shoulders and legs off the floor. Bent knees are the easier version."""
    cam, at, lens, size = (2.9, -1.0, 1.0), (0, .02, .20), 46, (800, 600)
    last, hold = 26, 22

    def matsize(self):
        return .75, 2.1

    def go(self, u, t):
        w = .4 * np.sin(max(0, t - 1) * 3)
        self.hips((0, 0, .118), mix([0, 1, .02], [0, 1, .02], u), bend=mix(4, 20, u), neck=mix(2, 12, u), nod=mix(0, 8, u))
        for s, m in SIDES:
            self.c.shoulder(s, lift=mix(4, 22, u), forward=6, cup=mix(0, 26, u))
            self.c.fingers(s, [6, 8, 5], spread=0, thumb=(0, 0, 6))
            self.c.p.solve()
            sho = self.c.p.P[f"upperarm01.{s}"]
            a = np.radians(mix(28, 152, u))                                    # from beside the hips, up and over
            d = np.array([m * .06, -np.cos(a), np.sin(a) * mix(.35, .85, u)])
            self.arm(s, sho + unit(d) * .508, d, mix([0, 0, -1], [m * -1, 0, 0], min(1, u * 2)), sho + out(m, .8, 0, -.2) * .5)
            hip = self.c.p.P[f"upperleg01.{s}"]
            ank = mix([m * .10, -.42, .085], [m * .055, -.83, .30], u)
            self.leg(s, ank, hip + [0, -.5, 1.2], mix([0, -1, .05], [0, -.93, .36], u), mix([0, -.05, -1], [0, -.36, -.93], u))


class SidePlank(Home):
    """Elbow under the shoulder, hips lifted until the body is one line."""
    cam, at, lens, size = (-2.9, -1.0, .9), (0, .0, .43), 42, (800, 600)
    last, hold = 24, 20

    def matsize(self):
        return .8, 2.0

    def go(self, u, t):
        c = self.c
        ank = np.array([0, .82, .085])
        sho = np.array([0, -.47, mix(.275, .315, u)])
        hip = ank + (sho - ank) * .628 + UP * mix(-.115, .012, u)
        up = unit(sho + UP * .02 - hip)
        left = np.cross([1., 0, 0], up)                        # back faces +x, left side down
        self.hips(hip, up, left=left, side=mix(8, 0, u), neck=0, tilt=mix(-6, 0, u))
        c.shoulder("L", lift=6, forward=0, cup=10)
        c.fingers("L", [6, 10, 6], spread=3, thumb=(0, 6, 6))
        c.p.solve()
        s0 = c.p.P["upperarm01.L"]
        self.arm("L", [s0[0] - .25, s0[1] - .02, .038], [-1, -.08, 0], DOWN, s0 + [.05, 0, -1])
        c.shoulder("R", lift=8, forward=0, cup=6)
        c.fingers("R", [8, 12, 8], spread=2, thumb=(0, 6, 8))
        c.p.solve()
        s1 = c.p.P["upperarm01.R"]
        d = mix([-.10, .75, .10], [-.02, -.04, 1], u)
        self.arm("R", s1 + unit(d) * .51, d, [-1, 0, .02], s1 + [.6, .2, .3])
        for s, z, y in (("L", .0, 0), ("R", .085, -.02)):
            h = c.p.P[f"upperleg01.{s}"]
            self.leg(s, ank + [0, y, z - .02], h + [-1, .4, 0], [-1, .12, 0], [0, 1, -.12])


class KneeRaise(Move):
    """Shoulders set, curl the pelvis and bring the knees to the chest without swinging."""
    last = 24
    play = [0] * 5 + upto(0, 24) + [24] * 6 + upto(24, 0)
    views = {"main": ((2.85, 1.8, 1.05), (0, -.12, .82), 48, (600, 800))}

    def __init__(self, figure):
        import moves
        super().__init__(figure)
        self.bar = moves.PullUp(figure)

    def set(self):
        self.bar.set()

    def pose(self, t):
        u = ease(t, 0, 1.2)
        self.bar.pose(.6)
        z = self.bar.low + .041
        c = self.c = self.bar.c
        self.bar.body(z, 1, 0)
        c.spine(bend=4 + 20 * u, neck=-4, nod=-4 + 10 * u)
        c.p.root_rot = axis_rot([1, 0, 0], 3) @ axis_rot([1, 0, 0], -26 * u)
        c.p.root = np.array([0, .03 + .06 * u, z + .012 * u])
        gaps = []
        for s, m in SIDES:
            lean = [.02 * m, .10, 1]
            c.reach(s, lean, [0, -1, .1], [m * .85, .35, 1.0], contact=lambda p, s=s: self.centre(p, s), point=[m * .255, 0, 1.62])
            gaps.append(c.gap)
            hip = c.p.P[f"upperleg01.{s}"]
            a = np.radians(mix(4, 112, u))
            k = np.radians(mix(10, 95, u))
            knee = hip + np.array([m * -.01, -np.sin(a), -np.cos(a)]) * .42
            ank = knee + np.array([m * -.02, -np.sin(a - k), -np.cos(a - k)]) * .435
            gaps.append(c.leg(s, ank, hip + (knee - hip) * 3 + [0, -.05, .05], [0, -.62 - .2 * u, -.75 + .3 * u], [0, .75 - .3 * u, -.62 - .2 * u]))
        return gaps

    def centre(self, p, s):
        k = f"finger3-1.{s}"
        d = unit(p.tail(k) - p.P[k])
        n = unit(np.cross(p.R[k] @ self.c.hand[s]["flex"], d))
        return p.tail(k) - d * .0145 + n * .0245


class SplitSquat(Home):
    """Long stance, front heel down, straight down until the back knee nears the floor."""
    cam, at, lens = (2.9, -1.7, 1.05), (0, 0, .78), 50
    last, hold = 26, 4

    def go(self, u, t):
        self.hips((0, mix(.02, .05, u), mix(.80, .53, u)), [0, -.10, 1], bend=2, nod=2)
        for s, m in SIDES:
            self.c.shoulder(s)
            self.on_hips(s, m)
        c = self.c
        self.feet_one("L", (.11, -.42), [.12, -1, .35])
        self.tiptoe("R", (-.11, .47), [-.12, -.35, -.6], lean=.075)

    def feet_one(self, s, spot, knee, toe=FWD):
        g = self.ground if self.mat else 0
        self.leg(s, [spot[0], spot[1], g + ANKLE], np.array([spot[0], spot[1], 0]) + knee, toe, DOWN)


class Hinge(Home):
    """Standing leg soft, hips travel back, back flat, free leg in line with the trunk."""
    cam, at, lens = (3.0, -.9, 1.05), (0, .05, .74), 46
    last, hold = 28, 5

    def go(self, u, t):
        a = np.radians(76 * u)
        up = np.array([0, -np.sin(a), np.cos(a)])
        self.hips((mix(.03, .055, u), .10 * u, .925 - .035 * u), up, bend=-1, neck=-8 * u, nod=-10 * u)
        c = self.c
        for s, m in SIDES:
            c.shoulder(s, forward=5 * u)
            self.relax(s)
            c.p.solve()
            sho = c.p.P[f"upperarm01.{s}"]
            self.arm(s, sho + out(m, .05, -.02 * (1 - u), -.505), out(m, 0, -.08, -1), out(m, -1, .1, 0), sho + out(m, .5, .8, -.3))
        self.leg("L", [.085, .02, self.ground + ANKLE], [.10, -2, .5], FWD, DOWN)
        hip = c.p.P["upperleg01.R"]
        d = unit(mix([-.03, .05, -1], [0, 1, -.10], u))
        self.leg("R", hip + d * mix(.80, .85, u) + [0, 0, .035 * (1 - u)], hip + mix([0, -1, -.4], [0, .3, -1], u), mix([0, -1, -.15], [0, -.10, -1], u), mix([0, .1, -1], [0, 1, -.1], u))


class CalfRaise(Home):
    """Straight up over the big toe, pause, lower slowly."""
    cam, at, lens = (2.4, -2.5, .95), (0, 0, .84), 50
    last, hold = 20, 10
    detail = ((1.0, -.75, .30), (.02, -.03, .10), 50)

    def go(self, u, t):
        h = 46 * u
        r = np.radians(h)
        rise = .135 * np.sin(r) + ANKLE * np.cos(r) - ANKLE
        self.hips((0, -.045 * u, .925 + rise + .006), [0, -.015, 1])
        for s, m in SIDES:
            self.c.shoulder(s)
            self.on_hips(s, m)
        self.feet([(.10, .0), (-.10, .0)], [out(m, .15, -1, .5) for _, m in SIDES], [out(m, .08, -1, 0) for _, m in SIDES], heel=(h, h))


class Seated(Home):
    """Sitting on a box with one forearm along the thigh."""
    mat = False
    cam, at, lens = (1.9, -1.9, 1.15), (.06, -.18, .66), 52

    def extra(self):
        w = S.wood()
        S.rounded("box", (.50, .42, .42), (0, .10, .21), w, .012)
        self.bell = Dumbbell()

    def sit(self):
        self.hips((0, 0, .53), [0, -.28, 1], bend=12, neck=6, nod=14)
        c = self.c
        for s, m in SIDES:
            c.shoulder(s, forward=8)
            hip = c.p.P[f"upperleg01.{s}"]
            self.leg(s, [m * .17, -.42, ANKLE], hip + [m * .10, -.8, .5], out(m, .15, -1, 0), DOWN)
        c.fingers("R", [16, 20, 12], spread=3, thumb=(0, 6, 8))
        k = c.p.P["lowerleg01.R"]
        self.arm("R", k + [-.02, .10, .085], [.1, -.92, -.35], [0, -.3, -1], [-.55, .1, .55])

    def forearm(self, along, palm, curl=(68, 92, 55)):
        c = self.c
        self.fist("L", curl)
        k = c.p.P["lowerleg01.L"]
        self.arm("L", k + [0, -.055, .085], along, palm, [.30, .35, .60])


class ReverseCurl(Seated):
    """Forearm supported, palm down, lift the back of the hand, lower for three seconds."""
    last, hold = 22, 6
    detail = ((1.05, -1.0, .86), (.14, -.44, .60), 60)

    def go(self, u, t):
        self.sit()
        a = np.radians(mix(-48, 38, u))
        self.forearm([0, -np.cos(a), np.sin(a)], [0, -np.sin(a), -np.cos(a)])

    def after(self):
        self.bell.put(*self.grip("L"))


class Turns(Seated):
    """Forearm supported, handle upright, turn the palm down then up, slowly."""
    last = 40
    play = upto(20, 40) + [40] * 4 + upto(40, 0) + [0] * 4 + upto(0, 20)
    detail = ReverseCurl.detail

    def go(self, u, t):
        self.sit()
        a = np.radians(mix(-68, 78, u))
        self.forearm([0, -1, .02], [-np.cos(a), 0, np.sin(a)])

    def after(self):
        at, ax = self.grip("L")
        self.bell.put(at + ax * .055, ax)
        self.bell.parts[1].hide_render = True


# ---------------------------------------------------------------- hands

class HandUp(Home):
    """A raised hand, close up."""
    mat = False
    cam, at, lens = (-.35, -1.35, 1.42), (.20, -.30, 1.36), 62
    last, hold = 20, 5

    def raised(self):
        self.hips((0, 0, .925), nod=6, look=14)
        c = self.c
        c.shoulder("R")
        self.relax("R")
        self.arm("R", [-.27, -.06, .87], [-.05, -.1, -1], [1, 0, 0], [-.6, .5, .8])
        c.shoulder("L", forward=8)

    def lift(self):
        self.arm("L", [.21, -.30, 1.32], [0, -.06, 1], [-.25, -1, -.05], [.42, -.05, .9])
        self.feet([(.12, 0), (-.12, 0)], [out(m, .2, -1, .5) for _, m in SIDES], [out(m, .2, -1, 0) for _, m in SIDES])


class FingerCurls(HandUp):
    """Open wide, then roll into a fist from the tips."""
    def go(self, u, t):
        self.raised()
        a = ease(t, 0, .65)
        b = ease(t, .3, 1.0)
        shut = self.fist_thumb("L", (72, 95, 60))
        self.c.fingers("L", [mix(-6, 72, b), mix(4, 95, a), mix(3, 60, a)], spread=mix(9, -3, u), thumb=(-14, -14, 0))
        w = ease(t, .45, 1.0)
        for k, q in shut.items():
            self.c.p.loc[k] = Slerp([0, 1], Rotation.from_matrix([self.c.p.loc[k], q]))(w).as_matrix()
        self.lift()


class FingerBand(HandUp):
    """Rubber band round the fingertips and thumb; open against it, close slowly."""
    def extra(self):
        self.band = S.Mat("band", S.CORAL, .5)
        self.o = None

    def go(self, u, t):
        self.raised()
        self.c.fingers("L", [mix(44, 4, u), mix(34, 10, u), mix(18, 6, u)], spread=mix(0, 11, u), thumb=mix((44, 10, 14), (0, -16, 4), u))
        self.lift()

    def after(self):
        p = self.c.p
        pts = [p.P[f"finger1-3.L"] * .5 + p.tail("finger1-3.L") * .5] + [p.P[f"finger{f}-3.L"] * .75 + p.tail(f"finger{f}-3.L") * .25 for f in "2345"]
        mid = np.mean(pts, 0)
        n = unit(np.cross(pts[1] - mid, pts[4] - mid))
        ring = [q + unit((q - mid) - n * ((q - mid) @ n)) * .011 for q in pts]
        ring = np.array(ring + ring[:1])
        fine = np.concatenate([ring[i] + (ring[i + 1] - ring[i]) * np.linspace(0, 1, 8, endpoint=False)[:, None] for i in range(5)])
        k = np.concatenate([fine[-3:], fine, fine[:3]])
        k = np.stack([np.convolve(k[:, i], np.ones(5) / 5, "same") for i in range(3)], 1)[3:-3]
        k = np.concatenate([k, k[:2]])
        v, f = S.tube_shape(k, .0028, 8)
        if self.o is None:
            self.o = S.mesh("band", v, f, self.band)
        S.move(self.o, v)
