"""Warm-ups and stretches. In a stretch the level says how long the muscle is, not how hard it works."""
from moves import ease, mix
from shots import Shot
from shots_home import _Mat


class Jog(Shot):
    """Legs take turns: x runs over one stride of both."""
    move = "jog"
    cam = (2.5, -2.2, .95), (0, 0, .80), 52
    main = ("calves.l", "calves.r", "quads.l", "quads.r", "glutes.l", "glutes.r")
    help = ("hamstrings.l", "hamstrings.r", "hip flexors.l", "hip flexors.r", "shins.l", "shins.r")
    # each leg lands and pushes off half a stride after the other
    levels = {
        "calves.l": [0, .15, .25, .2, .55, 1, .70, .9, .9, .15, 1, .15], "calves.r": [0, .8, .05, 1, .2, .9, .4, .15, .75, .2, 1, .8],
        ("quads.l", "glutes.l"): [0, .2, .25, .2, .5, 1, .58, 1, .85, .25, 1, .2], ("quads.r", "glutes.r"): [0, 1, .08, 1, .35, .25, .75, .2, 1, 1],
        "hamstrings.l": [0, .3, .2, .9, .4, .6, .7, .6, 1, .3], "hamstrings.r": [0, .6, .2, .6, .5, .3, .7, .9, .9, .6, 1, .6],
        ("hip flexors.l", "shins.l"): [0, 1, .15, .7, .45, .1, .7, .1, 1, 1], ("hip flexors.r", "shins.r"): [0, .1, .2, .1, .5, 1, .65, .7, .95, .1, 1, .1],
    }
    phases = [("Light, even steps", 0)]
    labels = [
        ("Calves", "spring you off\nthe ground", "calves.l", "r", .74, "main"), ("Quads", "catch you\neach step", "quads.l", "l", .46, "main"),
    ]


class ArmCircles(Shot):
    move = "armcircles"
    cam = (2.3, -2.5, 1.55), (0, 0, 1.28), 52
    main, help = ("front delts", "side delts"), ("rotator cuff", "upper traps", "serratus", "rear delts")
    # lifting to shoulder height is the heavy part, then the blades turn up for the last part
    levels = {"front delts": [0, .2, .22, 1, .32, 1, .5, .6, .8, .3, 1, .2], "side delts": [0, .2, .3, .7, .5, .8, .72, 1, .78, 1, 1, .2],
              ("upper traps", "serratus", "rotator cuff"): [0, .2, .45, 1, .55, 1, 1, .2], "rear delts": [0, .3, .5, .3, .75, 1, 1, .3]}
    phases = [("Forward and up", 0), ("Past your ears", .85), ("Back and down", 1.35)]
    labels = [
        ("Front shoulders", "lift the\narms", "front delts.l", "l", .12, "main"), ("Shoulder blades", "turn up as the\narms pass the ears", "serratus.l", "r", .74, "help"),
    ]


class Frog(_Mat):
    move = "frog"
    cam = (.9, 2.6, .85), (0, .06, .22), 50
    stretch, help = ("adductors",), ("abs",)
    levels = {"adductors": [0, .45, 1, 1], "abs": [0, .4, 1, 1]}
    phases = [("Set up", 0), ("Rock back", .1), ("Breathe", 1.5), ("Forward", None)]
    labels = [("Inner thighs", "get long as the\nhips move back", "adductors.l", "r", .12, "stretch")]


class LowLunge(_Mat):
    move = "lowlunge"
    cam = (-2.7, -1.5, .85), (0, .12, .52), 72
    stretch, main = ("hip flexors.r",), ("glutes.r",)
    help = ("abs",)
    levels = {"hip flexors.r": [0, .35, 1, 1], "glutes.r": [0, .3, .4, 1, 1, 1], "abs": [0, .3, .4, 1, 1, 1]}
    phases = [("Tuck the tail", 0), ("Sink forward", .3), ("Breathe", 1.4), ("Back up", None)]
    labels = [
        ("Hip flexors", "get long at the\nfront of the hip", "hip flexors.r", "l", .84, "stretch"), ("Glutes", "squeeze to\ntuck the tail", "glutes.r", "l", .28, "main"),
    ]


class Pigeon(_Mat):
    move = "pigeon"
    cam = (2.5, 1.55, .95), (0, .05, .24), 54
    stretch = ("glutes.l", "side glutes.l", "hip flexors.r")
    levels = {("glutes.l", "side glutes.l"): [0, .45, 1, 1], "hip flexors.r": [0, 1, 1, .8]}
    phases = [("Sit tall", 0), ("Fold forward", .1), ("Breathe", 1.6), ("Come up", None)]
    labels = [("Glutes", "front leg side\ngets long", "glutes.l", "r", .12, "stretch")]


class Straddle(_Mat):
    move = "straddle"
    cam = (1.0, -2.9, .80), (0, -.12, .26), 52
    stretch, help = ("adductors", "hamstrings"), ("hip flexors", "back extensors")
    levels = {("adductors", "hamstrings"): [0, .5, 1, 1], ("hip flexors", "back extensors"): [0, .5, 1, 1]}
    phases = [("Sit tall", 0), ("Tip forward", .1), ("Breathe", 1.5), ("Come up", None)]
    labels = [("Inner thighs", "get long", "adductors.l", "r", .14, "stretch")]


class Doorway(_Mat):
    move = "doorway"
    cam = (1.5, -2.9, 1.35), (0, -.02, 1.22), 58
    stretch = ("chest", "front delts", "biceps")
    levels = {("chest", "front delts", "biceps"): [0, .4, 1, 1]}
    phases = [("Forearms on the frame", 0), ("Step through", .3), ("Breathe", 1.4), ("Step back", None)]
    labels = [("Chest", "gets long as you\nstep through", "chest.l", "r", .74, "stretch"), ("Shoulders", "open at\nthe front", "front delts.r", "l", .66, "stretch")]


class ThreadNeedle(_Mat):
    move = "threadneedle"
    cam = (-2.0, -1.7, 1.45), (0, -.16, .30), 56
    stretch = ("rear delts.r", "mid traps.r", "rotator cuff.r", "lats.r")
    levels = {("rear delts.r", "mid traps.r", "rotator cuff.r", "lats.r"): [0, .3, 1, 1]}
    phases = [("Hands and knees", 0), ("Slide the arm under", .1), ("Breathe", 1.6), ("Back out", None)]
    labels = [("Between the blades", "gets long", "mid traps.r", "l", .10, "stretch"), ("Back of shoulder", "gets long", "rear delts.r", "l", .80, "stretch")]


class LatStretch(_Mat):
    move = "latstretch"
    cam = (2.6, .4, 1.75), (0, -.24, .86), 48
    stretch = ("lats", "teres", "chest", "triceps")
    levels = {("lats", "teres", "chest", "triceps"): [0, .4, 1, 1]}
    phases = [("Hands on the edge", 0), ("Hips back", .1), ("Breathe", 1.5), ("Walk in", None)]
    labels = [("Lats", "get long as the\nchest sinks", "lats.l", "r", .74, "stretch")]


class ForearmStretch(_Mat):
    """Palm down lengthens the back of the forearm, palm up the front."""
    move = "forearmstretch"
    stretch = ("extensors.l", "finger flexors.l", "wrist flexors.l")
    levels = {"extensors.l": [0, 1, .1, 1, .4, .3, 1, .1], ("finger flexors.l", "wrist flexors.l"): [0, .1, .6, .3, .92, 1, 1, 1]}
    phases = [("Palm down", 0), ("Turn over", .3), ("Palm up", 2.2), ("Turn back", None)]
    keys = (0, .3, 1)

    def camera(self, t):
        u = ease(t, .8, 1.9)                                          # up and round, to where the front of the forearm shows
        return mix([1.9, -1.35, 1.40], [-.60, -1.80, 2.20], u), (.05, -.38, 1.30), 78

    labels = [
        ("Extensors", "get long with\nthe palm down", "extensors.l", "l", .12, "stretch"), ("Finger flexors", "get long with\nthe palm up", "finger flexors.l", "l", .78, "stretch"),
    ]
