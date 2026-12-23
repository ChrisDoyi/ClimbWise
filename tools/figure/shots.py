"""What each loop shows: which muscles work, how hard at each point, from where, and what the labels point at.

`effort` gives every muscle group a level from 0 to 1, where 1 is that muscle's own hardest moment in the move (or, for a
stretch, its longest). The order in which muscles take over comes from studies that measured them, named at the shot; where
none is named it follows from how the move loads the joints. The exact shape between is an estimate either way.

The shots live in shots_bar.py, shots_home.py, shots_stretch.py and shots_wall.py; `SHOTS` collects them by name.
"""
import numpy as np

import catalog
from moves import ease, mix


class Shot:
    move = None                   # which movement from catalog.py
    figure, ghost = {}, ()
    main, help, stretch = (), (), ()             # muscle groups of anatomy.py, "calves" or one side "calves.l"
    levels, down = {}, {}         # group or groups: [x, level, x, level, ...], x from 0 to 1 through the move; `down` on the way back
    cam = None                    # where from, looking at, lens
    floor = 0
    fps = 20
    keys = (0, .5, 1)             # where in the move a label's anchor has to be seen
    phases = [("Start", 0)]       # name and the second it begins; None is the way back
    still = None                  # frame and the part of it to show small
    # text, small text, what it points at, side of the picture, height (0 top), kind
    labels = []

    def __init_subclass__(cls):
        if cls.move:
            m = catalog.MOVES[cls.move]
            for k in ("last", "play"):
                if k not in cls.__dict__ and not hasattr(cls, k):
                    setattr(cls, k, getattr(m, k))
            if not hasattr(cls, "size"):
                w, h = m.size if hasattr(m, "size") else (600, 800)
                cls.size = (800, 640) if w > h else (600, 800)

    def __init__(self, f):
        self.f = f
        self.m = catalog.MOVES[self.move](f)
        self.m.floor, self.m.thumbs = self.floor, {}

    def props(self):
        pass

    def camera(self, t):
        return self.cam

    @classmethod
    def effort(cls, t, back):
        x, out = t * cls.fps / cls.last, {}
        for table in (cls.levels, cls.down if back else {}):
            for groups, v in table.items():
                for g in (groups,) if isinstance(groups, str) else groups:
                    out[g] = float(curve(x, *zip(v[::2], v[1::2])))
        return out

    @classmethod
    def order(cls):
        """Frames as they are played: (number, on the way back). The way back has frames of its own, the effort differs."""
        top = len(cls.play) - 1 - cls.play[::-1].index(max(cls.play))
        return [(i, n > top) for n, i in enumerate(cls.play)]

    @classmethod
    def thumb(cls):
        """The frame and square used as the small still."""
        w, h = cls.size
        name, box = cls.still or (None, None)
        q = min(w, h) - 120
        return name or f"{max(cls.play):04d}", box or ((w - q) // 2, (h - q) // 2, (w + q) // 2, (h + q) // 2)


def curve(x, *points):
    """A smooth line through (x, level) points."""
    for (a, p), (b, q) in zip(points, points[1:]):
        if x <= b:
            return mix(p, q, ease(max(x, a), a, b))
    return points[-1][1]


def collect():
    import shots_bar
    import shots_home
    import shots_stretch
    import shots_wall
    out = {}
    for m in (shots_bar, shots_home, shots_stretch, shots_wall):
        for k, v in vars(m).items():
            if isinstance(v, type) and v.__module__ == m.__name__ and issubclass(v, Shot) and v.move and not k.startswith("_"):
                out[k.lower()] = v
    return out


def __getattr__(name):
    if name == "SHOTS":
        globals()["SHOTS"] = collect()
        return SHOTS
    raise AttributeError(name)
