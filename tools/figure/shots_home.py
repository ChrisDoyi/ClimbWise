"""Strength and forearm work at home."""
import numpy as np

import scene as S
from moves import ease, mix
from shots import Shot
from shots_bar import ARM_CUT


class _Mat(Shot):
    def props(self):
        if self.m.mat:
            S.rounded("mat", (*self.m.matsize(), .008), (0, self.m.matat, .004), S.Mat("mat", "#4a3a78", .85), .004)
        self.m.extra()


class PushUp(_Mat):
    """Down is a slow lowering, up is the work: the chest starts the push, the triceps finish it."""
    move = "pushup"
    cam = (1.35, -2.35, .30), (.05, -.10, .37), 64
    main, help = ("chest", "triceps"), ("front delts", "serratus", "abs", "obliques")
    levels = {("chest", "front delts"): [0, .35, .5, .6, 1, .9], "triceps": [0, .3, .5, .6, 1, .8], "serratus": [0, .7, 1, .45], ("abs", "obliques"): [0, .8, 1, .9]}
    down = {("chest", "front delts"): [0, .35, .5, .75, .8, 1, 1, 1], "triceps": [0, .4, .35, 1, .6, 1, 1, .8], "serratus": [0, 1, .15, 1, 1, .45], ("abs", "obliques"): [0, .8, .7, 1, 1, .9]}
    phases = [("Lower slowly", .3), ("Push", None)]
    labels = [
        ("Chest", "starts the\npush", "chest.l", "l", .78, "main"), ("Triceps", "straighten\nthe elbows", "triceps.l", "r", .76, "main"),
        ("Abs", "keep the\nbody straight", "obliques.l", "r", .10, "help"),
    ]


class PikePushUp(_Mat):
    """The same with the hips high, which moves the work to the shoulders."""
    move = "pikepushup"
    cam = (2.6, -1.35, .62), (0, -.17, .43), 62
    main, help = ("front delts", "side delts", "triceps"), ("upper traps", "serratus", "chest")
    levels = {("front delts", "side delts", "chest"): [0, .45, 1, .85], "triceps": [0, .35, 1, .75], ("upper traps", "serratus"): [0, .8, 1, .5]}
    down = {("front delts", "side delts", "chest"): [0, .45, .5, .8, .8, 1, 1, 1], "triceps": [0, .45, .35, 1, .6, 1, 1, .8], ("upper traps", "serratus"): [0, 1, .2, 1, 1, .5]}
    phases = [("Lower slowly", .3), ("Push", None)]
    labels = [
        ("Shoulders", "push you\nback up", "side delts.l", "l", .10, "main"), ("Triceps", "straighten\nthe elbows", "triceps.l", "r", .76, "main"),
    ]


class PullApart(_Mat):
    """Seen from behind, where the work is."""
    move = "pullapart"
    cam = (1.7, 2.3, 2.25), (.04, -.10, 1.25), 55
    main, help = ("rear delts", "mid traps"), ("rotator cuff", "low traps", "triceps", "teres")
    levels = {("rear delts", "rotator cuff", "teres"): [0, .25, .5, .7, .9, 1, 1, 1], ("mid traps", "low traps"): [0, .15, .5, .45, 1, 1], "triceps": [0, .4, 1, 1]}
    down = {("rear delts", "rotator cuff", "teres"): [0, .25, .5, .55, 1, .85], ("mid traps", "low traps"): [0, .15, .5, .35, 1, .85]}
    phases = [("Set", 0), ("Pull apart", .1), ("Hold", 1.2), ("Back slowly", None)]
    labels = [
        ("Middle traps", "squeeze the\nblades together", "mid traps.r", "r", .66, "main"), ("Rear shoulders", "open the\narms", "rear delts.l", "l", .60, "main"),
    ]


class Hollow(_Mat):
    move = "hollow"
    cam = (2.1, -1.9, 1.35), (0, -.02, .16), 48
    main, help = ("abs",), ("obliques", "hip flexors", "quads", "serratus")
    levels = {("abs", "obliques"): [0, .1, .4, .55, 1, 1], ("hip flexors", "quads", "serratus"): [0, .1, .3, .6, 1, 1]}
    phases = [("Lie flat", 0), ("Lift", .1), ("Hold", 1.2), ("Lower", None)]
    labels = [
        ("Abs", "press the lower\nback down", "abs.l", "r", .76, "main"), ("Hip flexors", "hold the\nlegs up", "hip flexors.l", "l", .16, "help"),
    ]


class SidePlank(_Mat):
    """The side nearest the floor does the lifting."""
    move = "sideplank"
    cam = (-2.8, -1.1, .75), (0, .02, .45), 44
    main, help = ("obliques.l", "side glutes.l"), ("abs", "side delts.l", "lats.l", "serratus.l", "obliques.r")
    levels = {("obliques.l", "side glutes.l", "side delts.l", "lats.l", "serratus.l"): [0, .2, .5, .8, 1, 1], ("abs", "obliques.r"): [0, .15, 1, 1]}
    phases = [("Set up", 0), ("Lift the hips", .1), ("Hold", 1.2), ("Lower", None)]
    labels = [
        ("Obliques", "lower side lifts\nthe hips", "obliques.l", "l", .78, "main"), ("Abs", "stop the\nbody turning", "abs.r", "r", .10, "help"),
    ]


class KneeRaise(Shot):
    move = "kneeraise"
    cam = (1.9, -2.7, 1.05), (0, -.08, .92), 64
    floor = -.8
    main, help = ("abs", "hip flexors"), ("obliques", "lats", "finger flexors", "serratus")
    # the hips bend first, the abs only work hard once the pelvis curls up
    levels = {"abs": [0, .15, .45, .45, 1, 1], "obliques": [0, .15, .45, .45, 1, 1], "hip flexors": [0, .2, .35, .85, .6, 1, 1, .9], ("lats", "finger flexors", "serratus"): [0, .6, 1, 1]}
    down = {("abs", "obliques"): [0, .15, .5, .55, 1, .85], "hip flexors": [0, .2, .5, .75, 1, .8]}
    phases = [("Hang", 0), ("Curl up", .1), ("Top", 1.2), ("Lower slowly", None)]
    labels = [
        ("Abs", "curl the\nhips up", "abs.l", "l", .52, "main"), ("Hip flexors", "lift the\nknees", "hip flexors.l", "r", .70, "main"),
    ]

    def __init__(self, f):
        super().__init__(f)
        self.m.bar.thumbs, self.m.bar.floor = {}, self.floor

    def props(self):
        S.tube("bar", [[x, 0, self.m.bar.BAR] for x in np.linspace(-.8, .8, 8)], .016, S.Mat("steel", "#4a3d5a", .35, Metallic=.7))


class SplitSquat(_Mat):
    """All about the front leg."""
    move = "splitsquat"
    cam = (3.0, -.9, .95), (0, -.02, .64), 57
    main, help = ("quads.l", "glutes.l"), ("hamstrings.l", "adductors.l", "side glutes.l", "calves.l", "quads.r")
    levels = {"quads.l": [0, .3, .5, .6, 1, 1], ("glutes.l", "hamstrings.l", "adductors.l", "side glutes.l"): [0, .2, .5, .5, 1, .95], ("calves.l", "quads.r"): [0, .3, 1, .9]}
    down = {"quads.l": [0, .3, .5, .85, 1, 1], ("glutes.l", "hamstrings.l", "adductors.l", "side glutes.l"): [0, .35, .45, .95, .7, 1, 1, .95], ("calves.l", "quads.r"): [0, .35, .7, 1, 1, .9]}
    phases = [("Stand", 0), ("Drop straight down", .1), ("Push up", None)]
    labels = [
        ("Quads", "straighten\nthe knee", "quads.l", "l", .40, "main"), ("Glutes", "straighten\nthe hip", "glutes.l", "r", .34, "main"),
    ]


class Hinge(_Mat):
    """The standing leg stretches under load, then pulls the hips forward."""
    move = "hinge"
    cam = (2.7, 1.5, 1.0), (0, .07, .70), 48
    main, help = ("hamstrings.l", "glutes.l"), ("back extensors", "side glutes.l", "calves.l", "low traps")
    levels = {("hamstrings.l", "back extensors", "low traps"): [0, .15, .5, .6, 1, 1], ("glutes.l", "side glutes.l", "calves.l"): [0, .15, .5, .5, 1, .9]}
    down = {"glutes.l": [0, .35, .45, .95, .75, 1, 1, .9], "side glutes.l": [0, .35, .7, 1, 1, .9], ("hamstrings.l", "back extensors", "low traps"): [0, .15, .5, .8, 1, 1]}
    phases = [("Stand", 0), ("Hips back", .1), ("Hips forward", None)]
    labels = [
        ("Hamstrings", "hold you, then\npull you up", "hamstrings.l", "l", .74, "main"), ("Glutes", "drive the hips\nforward", "glutes.l", "r", .74, "main"),
    ]


class CalfRaise(_Mat):
    move = "calfraise"
    cam = (1.0, 1.9, .55), (0, .02, .36), 58
    main, help = ("calves",), ("ankle",)
    levels = {"calves": [0, .2, .5, .7, 1, 1], "ankle": [0, .15, 1, 1]}
    down = {"calves": [0, .2, .5, .6, 1, .85]}
    phases = [("Stand", 0), ("Rise", .1), ("Pause", 1.0), ("Lower slowly", None)]
    labels = [
        ("Calves", "shorten to lift\nthe heels", "calves.l", "l", .30, "main"), ("Ankles", "keep you over\nthe big toes", "ankle.r", "r", .60, "help"),
    ]


class ReverseCurl(_Mat):
    move = "reversecurl"
    cam = (1.25, -1.05, .98), (.12, -.41, .62), 74
    main, help = ("extensors.l",), ("finger flexors.l", "brachioradialis.l")
    # a forearm weight is heaviest when the hand is level, and the muscle weaker when short
    levels = {"extensors.l": [0, .25, .5, .8, 1, 1], ("finger flexors.l", "brachioradialis.l"): [0, .5, 1, 1]}
    down = {"extensors.l": [0, .25, .5, .65, 1, .85]}
    phases = [("Hang down", 0), ("Lift", .1), ("Pause", 1.1), ("Lower slowly", None)]
    labels = [
        ("Extensors", "lift the back\nof the hand", "extensors.l", "l", .10, "main"),
    ]


class Turns(_Mat):
    """The weight sits at one end, so it is heaviest when the handle lies flat."""
    move = "turns"
    cam = (-.45, -1.45, 1.25), (.10, -.36, .68), 76
    main, help = ("pronators.l", "supinator.l"), ("biceps.l", "brachioradialis.l", "finger flexors.l")
    levels = {("supinator.l", "biceps.l"): [0, 1, .15, 1, .5, .25, 1, .1], "pronators.l": [0, .1, .5, .25, .85, 1, 1, 1], ("brachioradialis.l", "finger flexors.l"): [0, 1, .5, .5, 1, 1]}
    phases = [("Turn palm up", 1.0), ("Turn palm down", None)]
    labels = [
        ("Pronators", "turn the\npalm down", "pronators.l", "l", .74, "main"), ("Biceps", "turns the\npalm up", "biceps.l", "r", .12, "help"),
    ]


class _Hand(Shot):
    """One raised forearm with its hand in glass, from the little finger's side: flexors in front, extensors behind."""
    figure, ghost = {"clear": ("hand.L",), "hide": ARM_CUT, "only": "L"}, ("L",)
    size = (600, 800)
    cam = (.92, -1.32, .98), (.24, -.27, 1.29), 86
    main, help = ("extensors", "finger flexors"), ("hand", "thumb")

    def props(self):
        if hasattr(self.m, "o"):
            self.m.extra()

    def __init__(self, f):
        super().__init__(f)
        if hasattr(self.m, "after"):
            self.m.o = None if self.move == "fingerband" else 0


class FingerCurls(_Hand):
    move = "fingercurls"

    def camera(self, t):
        u = ease(t, .1, .9)                                           # round to the inside of the forearm as the fist closes
        return mix([.92, -1.32, .98], [.03, -1.70, .70], u), (.24, -.27, 1.29), 86

    levels = {"extensors": [0, 1, .15, 1, .5, .3, 1, .3], ("finger flexors", "hand", "thumb"): [0, .1, .5, .5, 1, 1]}
    phases = [("Open wide", 0), ("Roll into a fist", .3), ("Open again", None)]
    labels = [
        ("Finger flexors", "roll the\nfingers in", "finger flexors.l", "l", .70, "main"), ("Extensors", "open the\nhand", "extensors.l", "r", .86, "main"),
    ]


class FingerBand(_Hand):
    move = "fingerband"
    main, help = ("extensors",), ("hand", "thumb")
    levels = {("extensors", "hand", "thumb"): [0, .2, .5, .6, 1, 1]}
    down = {("extensors", "hand", "thumb"): [0, .2, .5, .5, 1, .85]}
    phases = [("Closed", 0), ("Open against the band", .1), ("Close slowly", None)]
    labels = [
        ("Extensors", "pull the\nfingers open", "extensors.l", "r", .86, "main"),
    ]
