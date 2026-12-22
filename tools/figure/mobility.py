"""Warm-up moves and stretches. Same ground rules as home.py."""
import numpy as np

import scene as S
from body import axis_rot, unit
from home import ANKLE, BACK, DOWN, FWD, UP, Home, out
from moves import SIDES, ease, mix


def wave(t, period):
    return 2 * np.pi * t / period


class Jog(Home):
    """Easy jog on the spot. Loops on its own, one stride of each leg."""
    mat = False
    cam, at, lens = (2.6, -2.1, 1.1), (0, 0, .86), 50
    last = 13
    play = list(range(14)) * 3

    def go(self, u, t):
        a = wave(t, .7)
        self.hips((0, 0, .868 + .022 * np.cos(2 * a)), [0, -.07, 1], bend=2, turn=5 * np.cos(a), look=-4 * np.cos(a))
        for s, m in SIDES:
            q = a + (0 if m > 0 else np.pi)
            up = max(0, np.cos(q)) ** 1.2                             # how far this knee is lifted
            back = max(0, np.cos(q + 1.0))
            hip = self.c.p.P[f"upperleg01.{s}"]
            pitch = np.radians(12 + 38 * np.clip(up + back * .4, 0, 1))
            ank = [m * .085, .03 + .02 * up + .15 * back, ANKLE + .018 + .27 * up + .06 * back]
            self.leg(s, ank, hip + out(m, .05, -1.2, .4), [0, -np.cos(pitch), -np.sin(pitch)], [0, np.sin(pitch), -np.cos(pitch)], toe_bend=10)
        for s, m in SIDES:
            w = -np.cos(a) * m                                        # arms go against the legs
            self.c.shoulder(s, forward=6 * w)
            self.c.fingers(s, [40, 60, 35], spread=0, thumb=(20, 6, 25))
            self.c.p.solve()
            sho = self.c.p.P[f"upperarm01.{s}"]
            e = np.radians(-14 + 34 * w)                              # upper arm swing, forward is plus
            el = sho + np.array([m * .07, -np.sin(e), -np.cos(e)]) * .27
            f = np.radians(8 + 30 * w)
            d = np.array([m * -.18, -np.cos(f), np.sin(f)])
            self.arm(s, el + unit(d) * .245, d, out(m, -1, 0, 0), el + (el - sho) * 3 + out(m, .2, 0, 0))


class ArmCircles(Home):
    """Big slow circles with straight arms: forward, up past the ears, then back and down."""
    mat = False
    cam, at, lens = (2.5, -2.3, 1.3), (0, 0, 1.05), 43
    last = 43
    play = list(range(44))

    def go(self, u, t):
        a = wave(t, 2.2)
        high = (1 - np.cos(a)) / 2
        back = max(0, -np.sin(a))
        self.hips((0, 0, .925), bend=2 - 5 * high)
        for s, m in SIDES:
            self.c.shoulder(s, lift=26 * high, forward=10 * np.sin(a), cup=30 * high)
            self.c.fingers(s, [10, 12, 8], spread=2, thumb=(0, 4, 8))
            self.c.p.solve()
            sho = self.c.p.P[f"upperarm01.{s}"]
            d = unit([m * (.16 + .34 * back), -np.sin(a), -np.cos(a)])
            self.arm(s, sho + d * .510, d, out(m, -1, 0, 0), sho + d * .25 + out(m, 1, .3 * np.cos(a), 0))
        self.feet([(.12, 0), (-.12, 0)], [out(m, .2, -1, .5) for _, m in SIDES], [out(m, .2, -1, 0) for _, m in SIDES])


class Kneeling(Home):
    """Shin on the mat: knee and ankle spots, top of the foot down."""
    def shin(self, s, ankle, knee, toes=BACK):
        self.leg(s, [ankle[0], ankle[1], self.ground + .058], [knee[0], knee[1], -.6], unit(np.asarray(toes, float)), UP)


class Frog(Home):
    """Forearms down, knees wide at right angles, rock the hips back toward the heels."""
    cam, at, lens, size = (2.1, 2.5, 1.35), (0, .0, .20), 50, (800, 600)
    last, hold = 30, 14

    def matsize(self):
        return 1.15, 1.7

    def go(self, u, t):
        z = mix(.300, .245, u)
        self.hips((0, mix(-.02, .16, u), z), [0, -1, mix(.02, .06, u)], bend=-3, neck=-8, nod=-4)
        for s, m in SIDES:
            hip = self.c.p.P[f"upperleg01.{s}"]
            self.leg(s, [m * .415, .45, .070], [m * 1.6, .02, -.35], out(m, .9, .45, -.05), out(m, -.4, .9, -.05))
            self.c.shoulder(s, forward=6 - 4 * u, lift=6 + 14 * u, cup=8 * u)
            self.palm(s, (m * .15, -.70), out(m, -.05, -1, 0), [m * .45, -.35, -.5], flat=.030)


class LowLunge(Kneeling):
    """Back knee down, tuck the tail and sink the hips forward."""
    cam, at, lens = (2.7, -1.7, .95), (0, .02, .56), 50
    last, hold = 28, 16

    def go(self, u, t):
        self.hips((0, mix(.09, -.055, u), mix(.440, .335, u)), [0, mix(-.12, .04, u), 1], bend=mix(2, -5, u), nod=2)
        c = self.c
        self.leg("L", [.10, -.40, self.ground + ANKLE], [.12, -1.6, .8], FWD, DOWN)
        self.shin("R", (-.10, .705), (-.10, .27))
        k = c.p.P["lowerleg01.L"]
        for s, m in SIDES:
            c.shoulder(s, forward=10)
            c.fingers(s, [14, 18, 12], spread=2, thumb=(0, 4, 8))
            self.arm(s, k + [m * .035 - .0, .085, .095 + (.018 if m < 0 else 0)], [m * -.45, -.85, -.35], [0, -.35, -1], k + [m * .9, .3, .1])


class Pigeon(Kneeling):
    """Front shin across the mat, back leg long, fold forward over the shin."""
    cam, at, lens, size = (2.6, -1.75, 1.15), (0, .03, .27), 47, (800, 600)
    last, hold = 32, 18

    def matsize(self):
        return .85, 2.0

    def go(self, u, t):
        self.hips((0, .10, .165), mix([0, -.85, .9], [0, -1, .32], u), bend=mix(0, 22, u), neck=mix(0, 10, u), nod=mix(2, 12, u))
        c = self.c
        self.leg("L", [-.185, -.235, .068], [.9, -.9, -.1], [-.25, -1, -.05], [-1, .2, -.1])
        hip = c.p.P["upperleg01.R"]
        self.shin("R", (hip[0] - .02, hip[1] + .835), (hip[0], hip[1] + .4))
        for s, m in SIDES:
            c.shoulder(s, forward=8, lift=16 * u, cup=20 * u)
            self.palm(s, (m * mix(.24, .20, u), mix(-.37, -.80, u)), out(m, .1, -1, 0), [m * 1.0, mix(.3, -.2, u), mix(.3, .1, u)])


class Straddle(Home):
    """Legs wide, kneecaps up, tip forward from the hips with a long back."""
    cam, at, lens, size = (1.3, -3.0, 1.35), (0, -.10, .30), 45, (800, 600)
    last, hold = 30, 18

    def matsize(self):
        return 1.7, 1.2

    matat = -.18

    def go(self, u, t):
        self.hips((0, .05, .118), mix([0, -.75, 1], [0, -1, .58], u), bend=mix(4, 14, u), neck=-6 * u, nod=-6 * u)
        c = self.c
        for s, m in SIDES:
            hip = c.p.P[f"upperleg01.{s}"]
            d = unit([m * np.sin(np.radians(54)), -np.cos(np.radians(54)), 0])
            a = hip + d * .838
            a[2] = self.ground + .058
            self.leg(s, a, hip + d * .4 + UP, unit(UP + d * .12), unit(d - UP * .12))
            c.shoulder(s, forward=8, lift=12 * u, cup=14 * u)
            self.palm(s, (m * .17, mix(-.37, -.70, u)), out(m, .05, -1, 0), [m * .9, .1, .45])


class Doorway(Home):
    """Forearms on the frame, elbows level with the shoulders, step through and let the chest open."""
    mat = False
    cam, at, lens = (2.5, 2.0, 1.4), (0, -.02, .98), 45
    last, hold = 28, 16

    def extra(self):
        w = S.wood()
        for x in (-.52, .52):
            S.rounded("post", (.10, .12, 2.04), (x, 0, 1.02), w, .008)
        S.rounded("top", (1.14, .12, .10), (0, 0, 2.09), w, .008)

    def go(self, u, t):
        self.hips((0, mix(.13, .0, u), mix(.872, .862, u)), [0, -.05, 1], bend=mix(1, -5, u), nod=1)
        c = self.c
        for s, m in SIDES:
            c.shoulder(s, lift=10, forward=mix(2, -16, u), cup=14)
            c.fingers(s, [4, 6, 4], spread=4, thumb=(0, 0, 6))
            self.arm(s, [m * .505, .090, 1.585], [m * .04, 0, 1], FWD, [m * .75, .10, 1.0])
        self.leg("L", [.10, -.22, ANKLE], [.12, -1.5, .5], FWD, DOWN)
        self.tiptoe("R", (-.10, .24), [-.1, -.6, .3], lean=.105)


class ThreadNeedle(Kneeling):
    """From hands and knees, slide one arm under the chest and rest that shoulder on the floor."""
    cam, at, lens, size = (1.9, -2.5, 1.2), (.05, -.16, .27), 48, (800, 600)
    last, hold = 32, 18

    def matsize(self):
        return 1.0, 1.8

    def go(self, u, t):
        c = self.c
        self.hips((0, mix(.10, .13, u), mix(.468, .462, u)), [0, -1, mix(.05, -.50, u)], left=[1, 0, .12 * u], bend=mix(0, 8, u), turn=46 * u, neck=mix(-6, 10, u), nod=mix(-4, 6, u), tilt=0)
        for s, m in SIDES:
            self.shin(s, (m * .10, .55), (m * .10, .11))
        c.shoulder("L", forward=4)
        self.palm("L", (.20, mix(-.36, -.46, u)), [.02, -1, 0], [1.2, mix(.3, -.1, u), .5])
        c.shoulder("R", forward=mix(2, 22, u))
        c.fingers("R", [mix(2, 12, u), 10, 8], spread=2, thumb=(0, 4, 6))
        lift = np.sin(np.pi * u) * .05
        w = mix([-.20, -.36, self.ground + .026], [.36, -.33, self.ground + .036], u) + UP * lift
        self.arm("R", w, mix([0, -1, 0], [1, .12, 0], ease(u, 0, .5)), mix([0, 0, -1], [0, 1, .02], ease(u, 0, .55)) if u < .55 else mix([0, 1, .02], [0, .15, 1], ease(u, .55, 1)),
                 mix([-.5, .2, .3], [-.2, -.6, .3], u))


class LatStretch(Home):
    """Hands on a table, walk the hips back and let the chest sink between the arms."""
    mat = False
    cam, at, lens, size = (3.0, -.9, 1.3), (0, -.18, .70), 40, (800, 600)
    last, hold = 30, 16

    def extra(self):
        w = S.wood()
        S.rounded("top", (.95, .42, .045), (0, -.95, .915), w, .010)
        leg = S.Mat("iron", "#2a2430", .42, Metallic=.6)
        for x in (-.42, .42):
            for y in (-1.11, -.79):
                S.rounded("leg", (.04, .04, .89), (x, y, .445), leg, .004)

    def go(self, u, t):
        self.hips((0, mix(-.03, .245, u), mix(.905, .870, u)), mix([0, -.72, .72], [0, -1, -.03], u), bend=mix(3, -6, u), neck=mix(-4, 4, u), nod=mix(0, 6, u))
        c = self.c
        for s, m in SIDES:
            c.shoulder(s, lift=mix(6, 24, u), forward=mix(6, 0, u), cup=mix(6, 30, u))
            c.fingers(s, [2, 6, 4], spread=3, thumb=(0, 6, 6))
            self.arm(s, [m * .19, -.785, .966], out(m, .03, -1, 0), DOWN, [m * 1.2, -.3, mix(.5, .7, u)])
            self.leg(s, [m * .12, .17, ANKLE], [m * .15, -1.2, .5], out(m, .08, -1, 0), DOWN)


class ForearmStretch(Home):
    """Arm long, draw the hand back with the other: palm down first, then palm up."""
    mat = False
    cam, at, lens = (1.9, -1.9, 1.35), (.05, -.20, 1.16), 60
    last = 48
    play = [0] * 16 + list(range(0, 48)) + [48] * 16 + list(range(48, 0, -1))

    def go(self, u, t):
        self.hips((0, 0, .925), nod=8, bend=2, turn=10)
        c = self.c
        a = ease(t, .15, 1.0)
        b = ease(t, .7, 1.7)
        d = ease(t, 1.4, 2.25)
        c.shoulder("L", forward=8, lift=2)
        c.shoulder("R", forward=22, lift=0)
        c.fingers("L", mix([10, 12, 8], [0, 5, 3], a), spread=1, thumb=(0, 0, 4))
        c.p.solve()
        sho = c.p.P["upperarm01.L"]
        # hand hangs from the wrist, swings level, turns over, then is drawn down again
        tip = mix(mix([0, -.18, -1], [0, -1, 0], a), [0, -.28, -1], d)
        roll = np.pi * b
        palm = np.array([-np.sin(roll), 0, -np.cos(roll)])
        palm = palm if a > .999 and d < .001 else unit(palm + (BACK * (1 - a) - 0) * 6 * (1 - b) + FWD * d * 6)
        w = sho + unit([-.40, -1, -.08]) * .505
        self.arm("L", w, tip, palm, sho + mix([.8, 0, -.7], [-.5, 0, -1], b))      # the whole arm turns with the palm
        free = np.sin(np.pi * np.clip((t - .1) / 2.2, 0, 1)) ** .7
        L = c.p
        k = (L.P["finger3-1.L"] + L.tail("finger3-1.L")) / 2
        face = L.R["wrist.L"] @ c.hand["L"]["palm"]
        c.fingers("R", [26, 30, 18], spread=1, thumb=(10, 4, 14))
        goal = k + FWD * .034 + [-.085, .0, .015]
        rest = np.array([-.10, -.36, 1.02])
        self.arm("R", mix(goal, rest, free), mix([1, -.12, -.12], [.8, -.55, .1], free), mix([0, 1, 0], [.1, .6, -.8], free), [-.75, -.10, .75])
        self.feet([(.12, 0), (-.12, 0)], [out(m, .2, -1, .5) for _, m in SIDES], [out(m, .2, -1, 0) for _, m in SIDES])
