"""Moves on the wall, seen from behind. Arms and legs take turns, so most muscles have a side."""
import catalog
import scene as S
from shots import Shot


class _Wall(Shot):
    """A plain dark wall that leans as far as the move needs."""

    def __init_subclass__(cls):
        super().__init_subclass__()
        cls.floor = catalog.MOVES[cls.move].FLOOR if hasattr(catalog.MOVES[cls.move], "FLOOR") else -1.05

    def props(self):
        y = self.m.WALL
        m = S.Mat("panel", "#35264a", .85)
        n = m.node("TexNoise", {"Vector": m.node("TexCoord").outputs["Object"], "Scale": 90, "Detail": 3})
        m.bump(n.outputs["Fac"], .25, .002)
        S.mesh("panel", [[-6, y, -3], [6, y, -3], [6, y, 6], [-6, y, 6]], [[0, 1, 2, 3]], m)
        self.m.gear(S.on_wall(y))
        if self.m.LEAN:                                                # a steep wall shades the climber
            pos, at, _ = self.cam
            S.lamp((pos[0] * .9, pos[1], pos[2] - .2), at, 1.4, 75, (1, .93, .88))


class EasyClimb(_Wall):
    move = "easyclimb"
    cam = (-1.7, 3.3, 1.05), (0, .02, .86), 47
    main = ("glutes.l", "glutes.r", "calves.l", "calves.r", "hamstrings.l", "hamstrings.r")
    help = ("lats.l", "lats.r", "extensors.l", "extensors.r", "quads.l", "quads.r", "low traps")
    # left foot up, stand on it, left hand; then the same on the right
    levels = {
        ("glutes.l", "quads.l", "hamstrings.l"): [0, .35, .05, .3, .25, .55, .35, 1, .42, 1, .55, .45, .75, .8, .82, .3, 1, .3],
        ("glutes.r", "quads.r", "hamstrings.r"): [0, .5, .15, .9, .28, .7, .45, .3, .75, .55, .88, 1, .95, 1, 1, .8],
        "calves.l": [0, .3, .25, .3, .42, .9, .5, 1, .54, 1, .7, .5, 1, .4], "calves.r": [0, .4, .15, .7, .5, .3, .78, .4, .94, 1, 1, 1],
        ("lats.l", "extensors.l"): [0, .5, .25, .7, .36, .15, .5, .3, .7, .7, .85, 1, .93, 1, 1, .6], ("lats.r", "extensors.r"): [0, .5, .3, .9, .4, 1, .47, 1, .6, .6, .82, .15, 1, .4],
        "low traps": [0, .5, .4, 1, .5, 1, .85, 1, 1, .7],
    }
    phases = [("Left foot", 0), ("Stand up", .85), ("Right foot", 1.85), ("Stand up", 2.55), ("Climb down", None)]
    labels = [
        ("Glutes", "your legs lift\nyou, not your arms", "glutes.l", "l", .74, "main"), ("Lats", "the holding arm\nkeeps you close", "lats.r", "r", .16, "help"),
    ]


class Feet(_Wall):
    """Placing one foot once, then standing on it."""
    move = "feet"
    cam = (-1.6, 3.1, .60), (-.05, .02, .52), 50
    main, help = ("hip flexors.r", "glutes.r", "calves.r"), ("glutes.l", "calves.l", "quads.r", "shins.r", "low traps", "lats")
    # lift and place the right foot, then stand up on it
    levels = {"hip flexors.r": [0, .1, .15, .5, .4, 1, .62, 1, .75, .4, 1, .2], ("glutes.r", "quads.r"): [0, .3, .15, .1, .68, .15, .85, 1, .92, 1, 1, .8], "calves.r": [0, .3, .15, .1, .65, .2, .9, 1, 1, 1],
              "shins.r": [0, .1, .2, .7, .5, 1, .62, 1, .8, .2, 1, .1], ("glutes.l", "calves.l"): [0, .4, .2, 1, .65, 1, .95, .4, 1, .35], ("low traps", "lats"): [0, .5, .3, 1, .65, 1, 1, .6]}
    phases = [("Look", 0), ("Place the foot", .4), ("Stand on it", 2.3), ("Back down", None)]
    labels = [
        ("Glutes", "push once the\nfoot is set", "glutes.r", "r", .68, "main"), ("Calves", "keep the foot\nstill and quiet", "calves.r", "r", .88, "main"),
    ]


class Board(_Wall):
    """Steep: fingers and lats hold you in, the backs of the legs keep the feet on."""
    move = "board"
    cam = (-3.1, 1.9, .55), (-.05, .42, .62), 47
    main = ("lats.l", "lats.r", "finger flexors.l", "finger flexors.r", "extensors.l", "extensors.r")
    help = ("glutes", "hamstrings", "back extensors", "low traps", "rear delts.l", "rear delts.r", "calves")
    levels = {
        ("lats.l", "rear delts.l"): [0, .5, .3, .6, .5, .95, .55, 1, .7, 1, .85, .75, 1, .7], ("finger flexors.l", "extensors.l"): [0, .5, .3, .6, .5, 1, .72, 1, .85, .75, 1, .7],
        ("lats.r", "rear delts.r", "finger flexors.r", "extensors.r"): [0, .5, .4, .7, .5, .15, .68, .2, .78, 1, .9, 1, 1, .8],
        ("glutes", "hamstrings", "back extensors", "calves"): [0, .4, .1, .5, .35, .5, .6, 1, .8, 1, 1, .7], "low traps": [0, .5, .5, 1, .8, 1, 1, .8],
    }
    phases = [("Foot up", 0), ("Reach", 1.0), ("Hold it", 1.75), ("Back", None)]
    labels = [
        ("Lats", "keep your chest\nnear the wall", "lats.l", "l", .50, "main"), ("Forearms", "catch the hold\nand keep it", "extensors.r", "r", .14, "main"),
        ("Hamstrings", "keep the\nfeet on", "hamstrings.l", "l", .76, "help"),
    ]


class BigMove(_Wall):
    move = "bigmove"
    cam = (-2.7, 2.7, .80), (-.02, .20, .78), 43
    main = ("glutes", "quads", "calves", "lats.l", "lats.r")
    help = ("hamstrings", "extensors.l", "extensors.r", "finger flexors.l", "finger flexors.r", "low traps", "biceps", "obliques")
    levels = {
        ("glutes", "quads", "hamstrings"): [0, .4, .33, .55, .48, 1, .56, 1, .68, .4, 1, .4], "calves": [0, .3, .35, .4, .55, 1, .63, 1, .75, .35, 1, .3],
        ("lats.l", "biceps"): [0, .3, .33, .35, .55, .9, .64, 1, .72, 1, 1, .8], ("extensors.l", "finger flexors.l"): [0, .4, .33, .5, .6, 1, .75, 1, 1, .7],
        "lats.r": [0, .3, .33, .35, .5, .6, .56, .2, .66, .3, .73, 1, .85, 1, 1, .8], ("extensors.r", "finger flexors.r"): [0, .4, .33, .5, .5, .5, .56, .1, .66, .2, .72, 1, .88, 1, 1, .8],
        ("low traps", "obliques"): [0, .3, .4, .4, .72, 1, .9, 1, 1, .8],
    }
    phases = [("Sink", 0), ("Drive with the legs", .65), ("Catch", 1.3)]
    labels = [
        ("Glutes", "start the move:\npush, do not pull", "glutes.l", "l", .74, "main"), ("Lats", "take over as\nyou catch", "lats.r", "r", .56, "main"),
    ]


class StraightArm(_Wall):
    """One arm hangs long while the legs and trunk turn and lift."""
    move = "straightarm"
    cam = (.9, 3.5, .95), (-.08, .06, .78), 46
    main, help = ("glutes.l", "obliques", "low traps.l"), ("lats.l", "rear delts.l", "extensors.l", "calves.l", "calves.r", "quads.l", "side glutes.l")
    levels = {
        ("glutes.l", "quads.l", "side glutes.l"): [0, .3, .35, .5, .65, 1, .82, 1, 1, .8], "obliques": [0, .2, .25, .6, .45, .8, .6, 1, .85, 1, 1, .8],
        ("low traps.l", "lats.l", "rear delts.l", "extensors.l"): [0, .4, .4, .7, .52, 1, .76, 1, .9, .7, 1, .7], ("calves.l", "calves.r"): [0, .3, .35, .5, .7, 1, 1, 1],
    }
    phases = [("Turn the hip in", 0), ("Legs lift", 1.0), ("Take the hold", 1.95), ("Back", None)]
    labels = [
        ("Lower traps", "hold the shoulder,\narm stays long", "low traps.l", "l", .40, "main"), ("Glutes", "do the lifting", "glutes.l", "l", .74, "main"),
    ]


class Flag(_Wall):
    """The standing leg's hip keeps the pelvis level while the other leg balances."""
    move = "flag"
    cam = (.9, 3.5, .90), (.06, .06, .70), 46
    main, help = ("side glutes.r", "glutes.r", "obliques"), ("lats.l", "low traps.l", "extensors.l", "calves.r", "side glutes.l", "quads.r")
    levels = {
        ("side glutes.r", "glutes.r", "quads.r", "calves.r"): [0, .35, .2, .6, .45, .8, .62, 1, .8, 1, 1, .8], "obliques": [0, .2, .25, .5, .45, .8, .6, 1, .82, 1, 1, .8],
        "side glutes.l": [0, .2, .3, .8, .45, 1, .8, 1, 1, .8], ("lats.l", "low traps.l", "extensors.l"): [0, .4, .4, .6, .52, 1, .74, 1, .9, .7, 1, .7],
    }
    phases = [("Slide the leg out", 0), ("Reach", 1.15), ("Hold the balance", 1.9), ("Back", None)]
    labels = [
        ("Side of the hip", "keeps the\nhips level", "side glutes.r", "r", .58, "main"), ("Lats", "holding arm", "lats.l", "l", .36, "help"),
    ]


class Ladders(_Wall):
    """Fingers and lats swap sides with every rung."""
    move = "ladders"
    cam = (-2.5, 2.9, .90), (0, .20, .80), 46
    main = ("finger flexors.l", "finger flexors.r", "extensors.l", "extensors.r", "lats.l", "lats.r")
    help = ("rear delts.l", "rear delts.r", "low traps", "biceps.l", "biceps.r", "brachialis.l", "brachialis.r", "calves")
    levels = {
        tuple(f"{g}.l" for g in ("finger flexors", "extensors", "lats", "rear delts", "biceps", "brachialis")): [0, .5, .09, 1, .22, 1, .32, .6, .36, .15, .46, .2, .57, 1, .70, 1, .79, .6, .83, .15, .94, .3, 1, .6],
        tuple(f"{g}.r" for g in ("finger flexors", "extensors", "lats", "rear delts", "biceps", "brachialis")): [0, .5, .08, .2, .22, .15, .34, 1, .46, 1, .55, .5, .6, .15, .70, .2, .82, 1, .94, 1, 1, .6],
        "low traps": [0, .5, .1, 1, 1, 1], "calves": [0, .5, .5, .8, 1, 1],
    }
    phases = [("Hand over hand, up", 0), ("Down again", None)]
    labels = [
        ("Lats", "left side holds,\nright hand moves", "lats.l", "l", .70, "main"), ("Forearms", "swap with\nevery rung", "extensors.r", "r", .16, "main"),
    ]
