"""Fingerboard, bar and pinch block shots."""
import numpy as np

import scene as S
from moves import ease, mix, upto
from shots import Shot, curve

ARM_CUT = r"Palmar apon|Palmaris longus|Flexor carpi radialis|retinaculum of wrist|metacarpal lig"      # opens the finger flexors to view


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


class _Hold(PullUp):
    """Pull to a height, stay there, lower again. `top` is the frame of the pull-up where it stops."""
    top = 52
    main, help = ("lats", "biceps", "brachialis"), ("low traps", "mid traps", "rear delts", "teres", "brachioradialis")
    labels = [
        ("Lats", "keep the\nbody up", "lats.l", "l", .66, "main"), ("Lower traps", "shoulders away\nfrom the ears", "low traps.r", "r", .66, "help"),
        ("Arms", "hold the\nangle", "brachialis.r", "r", .40, "main"),
    ]
    HOLD = 36

    def __init_subclass__(cls):
        cls.last = cls.top
        n = 2 if cls.top > 40 else 1
        cls.play = [0] * 5 + upto(0, 8) + upto(8, cls.top)[::n] + list(range(cls.top, cls.top + cls.HOLD)) + upto(cls.top, 0)[::n]
        cls.phases = [("Hang", 0), ("Pull", .5), ("Hold still", cls.top / 20), ("Lower", None)]
        cls.keys = (0, .5, 1)
        super().__init_subclass__()

    def __init__(self, f):
        super().__init__(f)
        go = self.m.pose
        self.m.pose = lambda t: go(min(t, self.top / 20))

    # Holding still tires the muscles, so the drive climbs through the hold.
    @classmethod
    def effort(cls, t, back):
        top = cls.top / 20
        x, held = min(1, max(0, (t - .3) / (top - .3))), ease(t, top, top + cls.HOLD / 20 - .2)
        work = curve(x, (0, .12), (1, .80)) + .20 * held
        low = curve(t, (0, .15), (.6, .9), (top, .75)) + .25 * held
        return {"lats": work, "teres": work, "rear delts": work, "biceps": work, "brachialis": work, "brachioradialis": work, "low traps": low, "mid traps": work}


class LockTop(_Hold):
    top = 52


class Lock90(_Hold):
    top = 25                                                        # where the elbows pass 90 degrees


class Lock120(_Hold):
    top = 18


class _Finger(HalfCrimp):
    """The same load on an open hand."""
    move = "openhang"
    angle = None
    labels = [
        ("Finger flexors", "do the holding", "finger flexors.l", "r", .82, "main"), ("Tendons", "carry the pull\nto the fingertips", ("tendon", "finger flexors.l"), "r", .60, "main"),
        ("Extensors", "hold the\nwrist steady", "extensors.l", "l", .60, "help"),
    ]


class GripOpen(_Finger):
    move = "openhang"


class GripFront3(_Finger):
    """Fewer fingers on the edge, which is glass here so that they show."""
    move = "front3hang"
    phases = [("Touch", 0), ("Add weight", .7), ("Hold", 1.9), ("Ease off", None)]

    def props(self):
        S.rounded("edge", (.125, .05, .03), (.2, -.075, self.m.EDGE - .015), S.Mat("clear", "#e8c79a", .25, Alpha=.30), .004)


class GripFront2(GripFront3):
    move = "front2hang"


class GripMiddle2(GripFront3):
    move = "middle2hang"


class Hang(Shot):
    """The whole body in a hang, from behind."""
    move = "hang"
    cam = (1.0, 3.3, 1.2), (0, .05, 1.10), 60
    floor = -.5
    main, help = ("finger flexors", "extensors", "low traps"), ("lats", "rotator cuff", "mid traps", "brachioradialis", "wrist flexors")
    levels = {("low traps", "mid traps"): [0, .15, .2, .55, .37, .9, .6, 1, 1, .95], ("finger flexors", "extensors", "wrist flexors", "brachioradialis"): [0, .12, .2, .15, .65, .85, 1, 1],
              ("lats", "rotator cuff"): [0, .12, .3, .5, .67, 1, 1, 1]}
    phases = [("Shoulders down", 0), ("Feet off", 1.0), ("Hold", 2.0), ("Feet back on", None)]
    labels = [
        ("Lower traps", "shoulder\nblades down", "low traps.r", "r", .62, "main"), ("Forearms", "hold the edge", "extensors.l", "l", .22, "main"),
        ("Lats", "steady the\nbody", "lats.l", "l", .68, "help"),
    ]

    def props(self):
        S.rounded("edge", (.62, .05, .03), (0, -.075, self.m.EDGE - .015), S.wood(), .004)


class FeetOnHang(Hang):
    """The same with the toes on the floor, taking weight off."""
    move = "feetonhang"
    cam = (1.5, 3.4, .9), (0, .06, .66), 47
    keys = (0, .5, 1)
    help = ("lats", "rotator cuff", "mid traps", "calves", "brachioradialis", "wrist flexors")
    levels = {("low traps", "mid traps"): [0, .15, .5, .9, 1, 1], ("finger flexors", "extensors", "wrist flexors", "brachioradialis"): [0, .12, .3, .2, 1, 1], ("lats", "rotator cuff"): [0, .12, 1, 1],
              "calves": [0, .3, .3, 1, 1, .4]}
    phases = [("Feet carry you", 0), ("Fingers take over", .5), ("Hold", 1.8), ("Ease off", None)]
    labels = [
        ("Lower traps", "shoulder\nblades down", "low traps.r", "r", .50, "main"), ("Forearms", "take the weight\nbit by bit", "extensors.l", "l", .12, "main"),
        ("Calves", "toes help\nless and less", "calves.l", "l", .72, "help"),
    ]


class Shrug(Shot):
    """Shoulder blades only: the lower traps and lats pull them down while the arms stay straight."""
    move = "shrug"
    cam = (1.0, 3.2, 1.45), (0, .05, 1.20), 74
    floor = -.8
    main, help = ("low traps", "lats"), ("mid traps", "teres", "serratus")
    levels = {("low traps", "lats", "mid traps", "teres", "serratus"): [0, .12, .5, .65, 1, 1]}
    down = {("low traps", "lats", "mid traps", "teres", "serratus"): [0, .15, .5, .45, 1, .75]}
    phases = [("Hang long", 0), ("Slide down", .15), ("Hold", 1.1), ("Rise slowly", None)]
    labels = [
        ("Lower traps", "draw the\nblades down", "low traps.r", "r", .62, "main"), ("Lats", "lift the body\na little", "lats.l", "l", .70, "main"),
    ]
    props = PullUp.props


class Pinch(Shot):
    """Thumb against fingers, then the legs stand the weight up."""
    move = "pinch"
    figure, ghost = {"clear": ("hand.L",)}, ("L",)
    main, help = ("thumb.l", "finger flexors.l"), ("extensors.l", "brachioradialis.l", "quads", "glutes", "upper traps.l")
    levels = {("thumb.l", "finger flexors.l"): [0, .55, .3, .85, 1, 1], ("extensors.l", "brachioradialis.l", "upper traps.l"): [0, .4, .3, .85, 1, 1], ("quads", "glutes"): [0, .7, .35, 1, 1, .25]}
    down = {("quads", "glutes"): [0, .6, .35, .8, 1, .25], ("thumb.l", "finger flexors.l"): [0, .5, 1, .9]}
    phases = [("Squeeze", 0), ("Stand up", .3), ("Hold", 1.3), ("Set down", None)]
    labels = [
        ("Thumb", "squeezes\nthe block", "thumb.l", "r", .66, "main"), ("Finger flexors", "press from the\nother side", "finger flexors.l", "r", .36, "main"),
        ("Legs", "do the\nlifting", "quads", "l", .74, "help"),
    ]

    def camera(self, t):
        u = ease(t, 0, 1.3)
        return (.10, -2.6, mix(.80, 1.10, u)), (.25, -.10, mix(.62, .92, u)), 92

    def props(self):
        self.m.extra()
