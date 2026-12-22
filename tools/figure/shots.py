"""What each loop shows: which muscles work, when, from where, and what the labels point at."""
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


class PullUp(Shot):
    move = "pullup"
    main, help = ("lats", "brachialis", "biceps"), ("low traps", "mid traps", "rear delts", "teres", "brachioradialis")
    # text, small text, what it points at, side of the picture, height (0 top), main or helping
    labels = [
        ("Lats", "elbows to\nthe ribs", "lats.l", "l", .66, "main"), ("Lower traps", "shoulder\nblades down", "low traps.r", "r", .66, "help"),
        ("Arms", "bend the\nelbows", "brachialis.r", "r", .40, "main"),
    ]

    def camera(self, t):
        up = ease(t, .3, 2.6)
        return (1.15, 3.1, 1.3), (0, .04, mix(1.17, 1.33, up)), 66

    def heat(self, t):
        first, pull = ease(t, 0, .6), ease(t, .3, 1.2)
        blades, arms = .12 + .88 * first, .12 + .88 * pull
        return {"low traps": blades, "mid traps": blades * .8, "lats": .12 + .88 * ease(t, .15, .9), "teres": arms, "rear delts": arms * .8, "brachialis": arms, "biceps": arms, "brachioradialis": arms}

    def props(self):
        S.tube("bar", [[x, 0, self.m.BAR] for x in np.linspace(-.8, .8, 8)], .016, S.Mat("steel", "#4a3d5a", .35, Metallic=.7))


class HalfCrimp(Shot):
    move = "hang"
    figure, ghost = {"clear": ("hand.L",), "hide": ARM_CUT, "only": "L"}, ("L",)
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

    def heat(self, t):
        load = ease(t, .5, 2.0)
        return {"finger flexors": .10 + .90 * load, "extensors": .1 + .7 * load, "wrist flexors": .1 + .7 * load}

    def props(self):
        S.rounded("edge", (.125, .05, .03), (.2, -.075, self.m.EDGE - .015), S.wood(), .004)


SHOTS = {"pullup": PullUp, "halfcrimp": HalfCrimp}
