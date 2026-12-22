"""Climbing on the wall. Holds are given as (left, up) in metres; the wall stands upright and the room leans."""
import numpy as np

import scene as S
from body import unit
from moves import SIDES, Move, ease, mix, upto


class Climb(Move):
    """Hands and feet go from hold to hold while the hips follow a path.

    `hands` and `feet`: for each side, the first hold and then (start, end, hold) for each move.
    `path`: (time, x, out from the wall, height, yaw, roll) for the hips.
    """
    WALL = -.16
    LEAN = 0
    FLOOR = -1.05
    grip = "jug"
    side = -1
    hands, feet, path = {}, {}, []
    look = ()                                        # (start, end, turn, nod)

    def set(self):
        w = S.wall(self.WALL)
        S.rubber_floor(self.FLOOR)
        self.thumbs = {}
        self.gear(w)
        k, at = self.side, np.array([0, .1, .75])
        S.lamp((2.3 * k, 2.3, 2.65), at, 1.1, 150, (1, .86, .70))
        S.lamp((-2.4 * k, 2.5, 1.2), at, 1.0, 100, (.45, .33, 1))
        S.lamp((.4 * k, 1.6, 3.3), at, .8, 34, (1, .55, .42))

    def gear(self, w):
        seen = set()
        for at in self.spots(self.hands):
            if at not in seen:
                self.hand_hold(w, at)
            seen.add(at)
        for i, at in enumerate(self.spots(self.feet)):
            if at not in seen:
                S.hold("chip", (-at[0], at[1] - .017), .052, self.foot_color(i), w, (i * 37) % 24 - 12)
            seen.add(at)

    def foot_color(self, i):
        return S.TEAL

    def hand_hold(self, w, at):
        if self.grip == "jug":
            S.hold("jug", (-at[0], at[1] - .022), .088, S.CORAL, w, (at[0] * 60) % 20 - 10)
        else:
            S.rounded("crimp", (.115, .034, .034), (at[0], self.WALL + .017, at[1] - .017), S.wood(), .006)

    @staticmethod
    def spots(limbs):
        for first, *moves in limbs.values():
            yield first
            for m in moves:
                if len(m) == 3:
                    yield m[2]

    def track(self, plan, t):
        """Where a limb is, and 0..1..0 while it travels."""
        at, air = np.array(plan[0], float), 0
        for a, b, to, *_ in plan[1:]:
            if t > a:
                u = ease(t, a, b)
                at = mix(at, to, u)
                air = np.sin(np.pi * u) if u < 1 else 0
        return at, air

    def along(self, t):
        rows = np.array(self.path, float)
        k = np.clip(np.searchsorted(rows[:, 0], t) - 1, 0, len(rows) - 2)
        return mix(rows[k], rows[k + 1], ease(t, rows[k, 0], rows[k + 1, 0]))[1:]

    def pose(self, t):
        x, y, z, yaw, roll = self.along(t)
        off = np.zeros(3)
        for _ in range(14):
            gaps = self.build(t, np.array([x, y, z]) + off, yaw, roll)
            if max(g for g, _ in gaps) < .0008:
                break
            for g, d in gaps:
                off = off + d * g * .8
        return [g for g, _ in gaps]

    def build(self, t, root, yaw, roll):
        c = self.c
        c.start(root, pitch=self.pitch(t), yaw=yaw, roll=roll)
        turn, nod = 0, 0
        for a, b, tn, nd in self.look:
            u = ease(t, a, b)
            turn, nod = mix(turn, tn, u), mix(nod, nd, u)
        c.spine(bend=self.bend(t), side=self.lean_side(t), turn=self.twist(t), neck=nod * .4, nod=nod, look=turn)
        gaps = []
        for s, m in SIDES:
            at, air = self.track(self.hands[s], t)
            up = np.clip((at[1] - root[2] - 1.02) / .25, 0, 1)
            c.shoulder(s, lift=8 + 16 * up, forward=4, cup=18 + 14 * up)
            if self.grip == "jug":
                c.fingers(s, mix([45, 70, 35], [28, 34, 20], air))
                c.p.loc.update(self.thumbs.get(s, {}))
                tip = lambda p, s=s: p.P[f"finger3-3.{s}"]
                point = np.array([at[0], self.WALL + .045 + .075 * air, at[1]])
                along = [.05 * m, -.22, 1]
            else:
                c.crimp(s, middle=(14, 78, 8))
                tip = lambda p, s=s: p.tail(f"finger3-3.{s}")
                point = np.array([at[0], self.WALL + .024 + .075 * air, at[1] + .0065])
                along = [.04 * m, .02, 1]
            c.reach(s, along, [0, -1, -.12], self.elbow(s, m, t), contact=tip, point=point)
            gaps.append((c.gap, unit(point - c.p.P[f"upperarm01.{s}"])))
            if self.grip == "jug" and s not in self.thumbs:
                self.thumbs[s] = c.tuck_thumb(s)
                c.reach(s, along, [0, -1, -.12], self.elbow(s, m, t), contact=tip, point=point)
        for s, m in SIDES:
            at, air = self.track(self.feet[s], t)
            hip = c.p.P[f"upperleg01.{s}"]
            toes, sole, knee = self.foot(s, m, t)
            free = self.free(s, t)
            point = np.array([at[0], self.WALL + .020 + .085 * air + .03 * free, at[1] + .03 * air])
            gaps.append((c.step(s, point, toes, sole, hip + knee), unit(point - hip)))
        return gaps

    # ---- defaults each move can change
    def pitch(self, t):
        return 2

    def bend(self, t):
        return 4

    def lean_side(self, t):
        return 0

    def twist(self, t):
        return 0

    def free(self, s, t):
        return 0

    def elbow(self, s, m, t):
        return [m * .80, .30, -.35]

    def foot(self, s, m, t):
        return [m * .60, -.80, -.12], [0, -.1, -1], np.array([m * .62, -.75, -.1])


class EasyClimb(Climb):
    """Big holds, vertical wall: a foot, then a hand, the hips moving over each new foot."""
    last = 68
    play = [0] * 3 + upto(0, 68) + [68] * 5 + upto(68, 0)
    views = {"main": ((-2.2, 3.2, .85), (0, .02, .76), 44, (600, 800))}
    hands = {"L": [(.23, 1.50), (1.05, 1.75, (.25, 1.90))], "R": [(-.23, 1.60), (2.70, 3.35, (-.21, 2.03))]}
    feet = {"L": [(.17, -.36), (.15, .85, (.25, .02))], "R": [(-.19, -.20), (1.85, 2.55, (-.23, .19))]}
    path = [(0, 0, .20, .42, 0, 0), (.75, -.05, .21, .45, 0, 1), (1.65, .06, .175, .66, 3, -2), (2.45, .08, .20, .70, 0, -2), (3.3, -.04, .175, .83, -3, 2)]
    look = [(0, .3, 14, 14), (.8, 1.2, 8, -14), (1.7, 2.0, -16, 14), (2.5, 2.8, -10, -14)]


class Board(Climb):
    """Steep board: feet stay on, hips stay close to the wall, long move, no swing."""
    LEAN = 35
    FLOOR = -.95
    grip = "crimp"
    last = 48
    play = [0] * 6 + upto(0, 48) + [48] * 8 + upto(48, 0)
    views = {"main": ((-2.9, 2.5, .55), (0, .42, .56), 43, (600, 800))}
    hands = {"L": [(.20, 1.47)], "R": [(-.16, 1.40), (1.15, 1.75, (-.24, 1.86))]}
    feet = {"L": [(.20, -.22)], "R": [(-.14, -.30), (.15, .80, (-.34, -.02))]}
    path = [(0, .02, .22, .37, 0, 0), (.8, .03, .22, .38, 0, 0), (1.7, -.08, .165, .60, -6, 3), (2.4, -.08, .18, .575, -4, 3)]
    look = [(0, .3, -22, 16), (.8, 1.1, -10, -16)]

    def gear(self, w):
        super().gear(w)
        rng = np.random.default_rng(4)
        taken = [*self.spots(self.hands), *self.spots(self.feet)]
        for i in range(5):
            for j in range(10):                                      # the rest of the board
                at = np.array([(i - 2) * .30 + rng.uniform(-.05, .05), -.25 + j * .26 + rng.uniform(-.05, .05)])
                if min(np.linalg.norm(at - q) for q in taken) > .17 and rng.random() < .75:
                    S.rounded("wood", (rng.uniform(.06, .13), .034, .032), (at[0], self.WALL + .017, at[1]), S.wood(), .006)

    def foot_color(self, i):
        return S.YELLOW

    def bend(self, t):
        return 1


class BigMove(Climb):
    """Sink onto straight arms, drive from the legs, let go at the top of the rise and catch the hold there."""
    LEAN = 15
    last = 38
    play = [0] * 10 + list(range(39)) + [38] * 18
    views = {"main": ((-2.7, 2.9, .75), (-.02, .20, .74), 42, (600, 800))}
    hands = {"L": [(.17, 1.40)], "R": [(-.17, 1.40), (1.02, 1.30, (-.12, 1.94))]}
    feet = {"L": [(.20, -.26)], "R": [(-.17, -.20)]}
    path = [(0, 0, .25, .27, 0, 0), (.65, .0, .34, .16, 0, 0), (1.25, -.02, .165, .80, -4, 0), (1.9, -.02, .20, .755, -2, 0)]
    look = [(0, .3, 0, -22)]

    def bend(self, t):
        return 6 - 8 * ease(t, .65, 1.2)


class StraightArm(Climb):
    """One hip to the wall, the holding arm long, the legs lift the body to the next hold."""
    last = 50
    play = [0] * 6 + upto(0, 50) + [50] * 8 + upto(50, 0)
    views = {"main": ((1.5, 3.4, .8), (-.08, .06, .68), 44, (600, 800))}
    side = 1
    hands = {"L": [(.22, 1.60)], "R": [(-.20, 1.44), (1.25, 1.95, (-.48, 1.74))]}
    feet = {"L": [(.30, -.16)], "R": [(-.16, -.36)]}
    path = [(0, .04, .27, .30, 0, 0), (.9, -.02, .25, .36, 34, 0), (1.9, -.25, .235, .50, 54, 8), (2.5, -.25, .235, .50, 54, 8)]
    look = [(.2, .8, -40, -8)]

    def foot(self, s, m, t):
        u = ease(t, .15, 1.0)
        if s == "R":                                                 # pivots onto the outside edge
            return mix([-.55, -.83, -.12], [.80, -.60, -.14], u), [0, -.1, -1], mix([-.62, -.75, -.1], [.45, -.75, -.35], u)
        return mix([.60, -.80, -.12], [.80, -.58, -.12], u), [0, -.1, -1], mix([.70, -.70, .0], [.95, -.35, .1], u)

    def elbow(self, s, m, t):
        return [m * .85, .25, -.2]


class Flag(Climb):
    """The free leg slides out to the side, long and quiet, and keeps the body from swinging as you reach."""
    last = 50
    play = [0] * 6 + upto(0, 50) + [50] * 8 + upto(50, 0)
    views = {"main": ((1.5, 3.4, .75), (.04, .06, .66), 45, (600, 800))}
    side = 1
    hands = {"L": [(.12, 1.56)], "R": [(-.20, 1.44), (1.20, 1.90, (-.45, 1.71))]}
    feet = {"L": [(.22, -.30), (.15, 1.15, (.68, -.20), "air")], "R": [(-.08, -.34)]}
    path = [(0, .05, .22, .36, 0, 0), (1.0, -.05, .21, .40, 0, 0), (1.9, -.14, .18, .49, -4, 9), (2.5, -.14, .18, .49, -4, 9)]
    look = [(.3, .9, -30, -8)]

    def free(self, s, t):
        return ease(t, .15, .6) if s == "L" else 0

    def foot(self, s, m, t):
        if s == "L":
            u = ease(t, .15, 1.1)
            return mix([.60, -.80, -.12], [.86, -.40, -.34], u), mix([0, -.1, -1], [-.30, -.35, -.9], u), mix([.62, -.75, -.1], [.5, -.75, .6], u)
        return super().foot(s, m, t)


class Ladders(Climb):
    """Rung to rung with the feet on: hands move one at a time, smooth and even."""
    LEAN = 15
    grip = "crimp"
    last = 62
    play = [0] * 3 + upto(0, 62) + [62] * 3 + upto(62, 0)
    RUNGS = [1.16 + .20 * i for i in range(6)]
    views = {"main": ((-2.4, 3.0, .75), (0, .20, .68), 43, (600, 800))}
    hands = {"L": [(.19, RUNGS[1]), (1.0, 1.55, (.19, RUNGS[2])), (2.45, 3.0, (.19, RUNGS[3]))],
             "R": [(-.19, RUNGS[1]), (.25, .80, (-.19, RUNGS[2])), (1.75, 2.3, (-.19, RUNGS[3]))]}
    feet = {"L": [(.17, -.36)], "R": [(-.17, -.36)]}
    path = [(0, 0, .23, .22, 0, 0), (.8, .03, .22, .27, 0, 0), (1.55, -.03, .21, .36, 0, 0), (2.3, .03, .20, .45, 0, 0), (3.05, 0, .19, .53, 0, 0)]
    look = [(0, .3, 0, -14)]

    def gear(self, w):
        m = S.wood()
        S.rounded("board", (.92, .018, 1.30), (0, self.WALL + .009, 1.66), S.Mat("ply", "#8d6a4c", .7), .004)
        for z in self.RUNGS:
            S.rounded("rung", (.84, .030, .030), (0, self.WALL + .033, z - .015), m, .007)
        for at in self.spots(self.feet):
            S.hold("chip", (-at[0], at[1] - .017), .052, S.TEAL, w)
