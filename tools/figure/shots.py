"""What each loop shows: which muscles work, how hard at each point, from where, and what the labels point at.

`effort` gives every muscle group a level from 0 to 1, where 1 is that muscle's own hardest moment in the move. The order
in which muscles take over comes from studies that measured them (named at each shot); the exact shape between is an estimate.
"""
import numpy as np

import catalog
import scene as S
from moves import ease, mix, upto

ARM_CUT = r"Palmar apon|Palmaris longus|Flexor carpi radialis|retinaculum of wrist|metacarpal lig"      # opens the finger flexors to view


class Shot:
    size = (600, 800)
    figure, ghost = {}, ()
    main, help = (), ()
    floor = -.8
    fps = 20
    keys = (0, .5, 1)            # where in the move a label's anchor has to be seen

    def __init__(self, f):
        self.f = f
        self.m = catalog.MOVES[self.move](f)
        self.m.floor, self.m.thumbs = self.floor, {}
        self.last, self.play = self.m.last, self.m.play

    def props(self):
        pass

    @classmethod
    def order(cls):
        """Frames as they are played: (number, on the way back). The way back has frames of its own, the effort differs."""
        play = catalog.MOVES[cls.move].play
        top = len(play) - 1 - play[::-1].index(max(play))
        return [(i, n > top) for n, i in enumerate(play)]


def curve(x, *points):
    """A smooth line through (x, level) points."""
    for (a, p), (b, q) in zip(points, points[1:]):
        if x <= b:
            return mix(p, q, ease(max(x, a), a, b))
    return points[-1][1]


class PullUp(Shot):
    move = "pullup"
    still = "0030", (60, 190, 540, 670)
    main, help = ("lats", "brachialis", "biceps"), ("low traps", "mid traps", "rear delts", "teres", "brachioradialis")
    # text, small text, what it points at, side of the picture, height (0 top), main or helping
    labels = [
        ("Lats", "elbows to\nthe ribs", "lats.l", "l", .66, "main"), ("Lower traps", "shoulder\nblades down", "low traps.r", "r", .66, "help"),
        ("Arms", "bend the\nelbows", "brachialis.r", "r", .40, "main"),
    ]

    def camera(self, t):
        up = ease(t, .3, 2.6)
        return (1.15, 3.1, 1.3), (0, .04, mix(1.17, 1.33, up)), 66

    # Youdas 2010 (J Strength Cond Res 24:3404): the lower trapezius starts the pull, biceps and lats finish it.
    # Average levels there: lats 117-130 % of a maximal squeeze, biceps 78-96, lower trapezius 45-56.
    phases = [("Hang", 0), ("Pull", .5), ("Top", 2.35), ("Lower", None)]

    @staticmethod
    def effort(t, back):
        x = max(0, (t - .3) / 2.3)                                      # 0 hanging, 1 chin over the bar
        if back:
            lats, arms = curve(x, (0, .15), (.25, .45), (.7, .72), (1, .75)), curve(x, (0, .12), (.3, .5), (.8, .75), (1, .8))
            low, mid = curve(x, (0, .35), (.3, .55), (1, .6)), curve(x, (0, .2), (1, .7))
        else:
            low = curve(t, (0, .15), (.55, 1), (.9, 1), (1.8, .65), (2.6, .6))
            lats = curve(x, (0, .15), (.35, .6), (.72, 1), (.9, 1), (1, .9))
            arms = curve(x, (0, .12), (.4, .5), (.85, 1), (1, 1))
            mid = curve(x, (0, .15), (.5, .5), (1, 1))
        return {"low traps": low, "mid traps": mid, "lats": lats, "teres": lats, "rear delts": lats, "brachialis": arms, "biceps": arms, "brachioradialis": arms}

    def props(self):
        S.tube("bar", [[x, 0, self.m.BAR] for x in np.linspace(-.8, .8, 8)], .016, S.Mat("steel", "#4a3d5a", .35, Metallic=.7))


class PullUpArm(PullUp):
    """The same pull from the front, close on one arm."""
    still = "0040", (60, 190, 540, 670)
    main, help = ("biceps", "brachialis"), ("brachioradialis", "lats", "teres")
    labels = [
        ("Biceps", "gets shorter\nand thicker", "biceps.l", "r", .07, "main"),
        ("Brachialis", "pulls from\nunderneath", "brachialis.l", "r", .82, "main"),
    ]

    def camera(self, t):
        P = self.m.c.p.P                                                # rides along with the upper arm
        at = (P["upperarm01.L"] + P["lowerarm01.L"]) / 2 + [.02, 0, .03]
        return at + [-.25, -1.5, .08], at, 118


class HalfCrimp(Shot):
    move = "hang"
    figure, ghost = {"clear": ("hand.L",), "hide": ARM_CUT, "only": "L"}, ("L",)
    still = "0060", (60, 90, 480, 510)
    main, help = ("finger flexors",), ("extensors", "wrist flexors")
    floor = -.5
    labels = [
        ("Finger flexors", "do the holding", "finger flexors.l", "r", .82, "main"), ("Tendons", "carry the pull\nto the fingertips", ("tendon", "finger flexors.l"), "r", .60, "main"),
        ("Extensors", "hold the\nwrist steady", "extensors.l", "l", .60, "help"),
    ]
    angle = ("finger2-1.L", "finger2-2.L", "finger2-3.L")          # the bend a half crimp is judged by
    angle_text = ("About 90°", "at the middle joints", .37, .045, (1.3, 2.1))

    def camera(self, t):
        a = np.radians(mix(-52, 6, ease(t, .2, 2.9)))
        at = np.array([.2, -.04, 1.495])
        return at + .72 * np.array([-np.cos(a), np.sin(a), .02]), at, 76

    # Ferrer-Uris 2023 (PeerJ 11:e15464): in a crimp both finger flexors work hardest, the extensors work along.
    # A muscle that tires needs more drive for the same load, so the flexors peak at the end of the hang.
    phases = [("Feet on", 0), ("Weight on", .7), ("Hold", 1.9), ("Feet back on", None)]

    @staticmethod
    def effort(t, back):
        load = ease(t, .6, 1.9)
        flex, ext = .12 + .70 * load + .18 * ease(t, 1.8, 3), .12 + .78 * load + .10 * ease(t, 1.8, 3)
        return {"finger flexors": flex, "extensors": ext, "wrist flexors": ext}

    def props(self):
        S.rounded("edge", (.125, .05, .03), (.2, -.075, self.m.EDGE - .015), S.wood(), .004)


SHOTS = {"pullup": PullUp, "pulluparm": PullUpArm, "halfcrimp": HalfCrimp}
