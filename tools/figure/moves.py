"""The exercises. Each has set(), which builds its wall and gear, and pose(t), t seconds into the movement.

Form comes from coaching sources, listed with each move, not from any one video.
"""
import numpy as np

import rig
import scene as S
from body import axis_rot, unit

SIDES = (("L", 1), ("R", -1))


def ease(t, a, b):
    """0 before a, 1 after b, smooth between."""
    x = np.clip((t - a) / (b - a), 0, 1)
    return x * x * x * (x * (6 * x - 15) + 10)


def mix(a, b, u):
    return np.asarray(a, float) * (1 - u) + np.asarray(b, float) * u


def lights(at, side=1):
    """Warm key on the camera's side, violet from the other, a little coral from above."""
    S.lamp((2.3 * side, 2.3, at[2] + 1.9), at, 1.1, 135, (1, .86, .70))
    S.lamp((-2.6 * side, 1.3, at[2] + .7), at, 1.0, 85, (.45, .33, 1))
    S.lamp((.4 * side, 1.2, at[2] + 2.6), at, .8, 26, (1, .55, .42))


def upto(a, b):
    """Frame numbers from a toward b, b left out."""
    return list(range(a, b, 1 if b > a else -1))


class Move:
    """`last` is the final frame to draw at 20 a second; `play` is the order the loop shows them in."""
    shoes = True

    def after(self):
        """Move props once the body is in place."""

    def __init__(self, figure):
        self.f, self.c = figure, rig.Climber(figure.b)


def straighten(build, extent, lo, hi):
    """Find the body height that leaves the arms `extent` straight, then build that pose."""
    for _ in range(16):
        mid = (lo + hi) / 2
        if build(mid) > extent:
            lo = mid
        else:
            hi = mid
    build(hi)
    return hi


class HalfCrimpHang(Move):
    """Half crimp hang on a 20 mm edge.

    Middle joints near 90 degrees and end joints straight, not bent back; arms almost straight with a few
    degrees of elbow bend; shoulder blades drawn down so the body does not sag; weight comes off the feet
    gradually. (Neil Gresham on UKClimbing, The Climbing Doctor)
    """
    last = 60
    play = [0] * 6 + upto(0, 40) + upto(40, 60) + upto(60, 40) + upto(40, 0)
    views = {"main": ((1.85, 3.3, 1.0), (0, .06, .665), 52, (600, 800)), "detail": ((-.17, .16, 1.69), (.185, -.035, 1.585), 48, (400, 400))}
    EDGE = 1.60

    def set(self):
        S.wall(-.10)
        self.floor = -.50
        S.rubber_floor(self.floor)
        w = S.wood()
        S.rounded("plate", (.66, .03, .20), (0, -.085, self.EDGE + .02), w, .008)
        S.rounded("edge", (.62, .022, .028), (0, -.060, self.EDGE - .014), w, .005)
        lights((0, .1, .8))

    def pose(self, t):
        c = self.c
        on = ease(t, 0, 1.1)                                 # shoulders set
        up = ease(t, .9, 2.0)                                # feet leave the floor
        breath = 2 * ease(t, 2.0, 3.0)
        straighten(lambda z: self.body(z, on, up, breath), .9985 - .0045 * on, .1, .6)
        gaps = []
        for s, m in SIDES:
            hip = c.p.P[f"upperleg01.{s}"]
            stand = np.array([m * .10, .165, self.floor + .112])
            tucked = hip + [m * .0, .27, -.755]
            gaps.append(c.leg(s, mix(stand, tucked, up), hip + mix([m * .35, -1, -.4], [m * .15, -1, -.6], up),
                              toes=mix([m * .25, -1, -.28], [m * .12, -.55, -.85], up), sole=mix([0, -.28, -1], [0, .85, -.55], up)))
        return gaps

    def body(self, z, on, up, breath):
        c = self.c
        c.start((0, .205 - .02 * up, z), pitch=1 + 3 * up)
        c.spine(bend=3 + 3 * up + .4 * breath, neck=-6, nod=-3 + 1 * on)
        for s, m in SIDES:
            c.shoulder(s, lift=27 - 13 * on + .3 * breath, forward=5 - 4 * on, cup=32 - 4 * on)
            c.crimp(s)
            tip = (lambda p, s=s: p.tail(f"finger3-3.{s}"))
            c.reach(s, [.02 * m, .03, 1], [0, -1, 0], [m * .75, .28, .9], contact=tip, point=[m * .195, -.068, self.EDGE + .0075])
        return c.extent


class PullUp(Move):
    """Strict pull-up on a bar.

    Hands a little wider than the shoulders, palms away. Shoulder blades draw down first, then elbows travel
    down toward the ribs, chest leads, chin clears the bar, no swing. Lower slower than you pull and finish
    with straight arms. Legs quiet, ribs down. (The Climbing Doctor, Climbing.com, Tom Randall)
    """
    last = 52
    play = [0] * 5 + upto(0, 8) + upto(8, 52)[::2] + [52] * 7 + upto(52, 0)       # down takes twice as long as up
    views = {"main": ((1.85, 3.3, 1.15), (0, .06, .83), 49, (600, 800)), "detail": ((-.05, .42, 1.75), (.24, 0, 1.60), 50, (400, 400))}
    BAR = 1.62

    def set(self):
        S.wall(-.55)
        S.rubber_floor(-.80)
        steel = S.Mat("steel", "#2a2430", .38, Metallic=.8)
        a = np.linspace(0, 2 * np.pi, 33)[:-1]
        n = len(a)
        v = [[x, .016 * np.cos(q), self.BAR + .016 * np.sin(q)] for x in (-.75, .75) for q in a]
        S.mesh("bar", v, [[i, (i + 1) % n, n + (i + 1) % n, n + i] for i in range(n)], steel)
        for x in (-.62, .62):
            S.rounded("arm", (.045, .56, .045), (x, -.28, self.BAR), steel)
            S.rounded("foot", (.14, .012, .22), (x, -.544, self.BAR), steel)
        lights((0, .1, .9))
        self.thumbs = {}

    def pose(self, t):
        c = self.c
        on = ease(t, 0, .6)
        up = ease(t, .3, 2.6)
        if not hasattr(self, "low"):
            self.low = straighten(lambda z: self.body(z, 0, 0), .998, .1, .6)
        self.body(self.low + .036 * on + .56 * up, on, up)
        gaps = [c.gap]
        for s, m in SIDES:
            hip = c.p.P[f"upperleg01.{s}"]
            gaps.append(c.leg(s, hip + [m * -.045, -.10 - .03 * up, -.745], hip + [m * .1, -1, -.3],
                              toes=[m * .08, -.62, -.8], sole=[0, .8, -.62]))
        return gaps

    def body(self, z, on, up):
        c = self.c
        arc = np.sin(np.pi * up)
        c.start((0, .055 + .055 * up + .05 * arc, z), pitch=3 - 13 * up - 3 * arc)
        c.spine(bend=4 - 9 * up, neck=-4 + 4 * up, nod=-6 + 14 * up)
        for s, m in SIDES:
            c.shoulder(s, lift=26 - 12 * on - 14 * up, forward=5 - 4 * on - 9 * up, cup=32 - 5 * on - 29 * up)
            c.fingers(s, [38, 66, 58], thumb=(0, 0, 0))
            c.p.loc.update(self.thumbs.get(s, {}))

            def centre(p, s=s):
                k = f"finger3-1.{s}"
                d = unit(p.tail(k) - p.P[k])
                n = unit(np.cross(p.R[k] @ c.hand[s]["flex"], d))
                return p.tail(k) - d * .0145 + n * .0245
            lean = mix([.02 * m, .10, 1], [-.06 * m, .16, 1], up)
            elbow = mix([m * .85, .35, 1.0], [m * .52, .10, .2], up)
            c.reach(s, lean, [0, -1, .1], elbow, contact=centre, point=[m * .255, 0, self.BAR])
            if s not in self.thumbs:
                self.thumbs[s] = c.wrap_thumb(s, [1, 0, 0], [0, 0, self.BAR], .026, [0, -.8, -.45])
        return c.extent


class QuietFeet(Move):
    """Quiet feet: place each foot once.

    Look at the foothold until the foot is on it, land the inside edge by the big toe, slow for the last few
    centimetres, then move the hips over that foot and stand up. Arms stay long. (Gripped, UKClimbing, REI)
    """
    last = 66
    play = [0] * 6 + upto(0, 66) + [66] * 14 + upto(66, 0)
    views = {"main": ((-2.15, 2.75, .62), (-.05, .02, .56), 49, (600, 800)), "detail": ((-1.05, .62, .02), (-.33, -.06, -.13), 60, (400, 400))}
    LOW, HIGH, STAY = np.array([-.17, 0, -.40]), np.array([-.37, 0, -.10]), np.array([.19, 0, -.36])
    HANDS = {"L": np.array([.33, 0, 1.55]), "R": np.array([-.25, 0, 1.575])}
    WALL, LEAN = -.16, 0

    def set(self):
        w = S.wall(self.WALL)
        S.rubber_floor(-1.05)
        self.gear(w)
        lights((0, .1, .6), -1)
        self.thumbs = {}

    def gear(self, w):
        for at, c, turn in ((self.LOW, S.TEAL, 0), (self.HIGH, S.YELLOW, 8), (self.STAY, S.TEAL, -6)):
            S.hold("chip", (-at[0], at[2] - .017), .052, c, w, turn)
        for at in self.HANDS.values():
            S.hold("jug", (-at[0], at[2] - .022), .088, S.CORAL, w)

    def pose(self, t):
        look = ease(t, 0, .6)
        lift = ease(t, .4, 2.1)
        press = ease(t, 2.3, 3.3)
        c = self.c
        x, z = .035 - .165 * press + .03 * lift, .355 + .115 * press
        c.start((x, .20 - .035 * press, z), pitch=2, yaw=-4 * lift, roll=-3 * press)
        c.spine(bend=3 + 4 * look, side=-5 * press + 3 * lift, turn=-6 * look, neck=8 * look, nod=15 * look, look=-30 * look)
        gaps = []
        for s, m in SIDES:
            c.shoulder(s, lift=13, forward=4, cup=24)
            c.fingers(s, [45, 70, 35])
            c.p.loc.update(self.thumbs.get(s, {}))
            c.reach(s, [.05 * m, -.22, 1], [0, -1, -.12], [m * .85, .25, .8], contact=lambda p, s=s: p.P[f"finger3-3.{s}"],
                    point=self.HANDS[s] + [0, self.WALL + .045, .0])
            if s not in self.thumbs:
                self.thumbs[s] = c.tuck_thumb(s)
            gaps.append(c.gap)
        top = self.WALL + .020
        hip = c.p.P["upperleg01.L"]
        gaps.append(c.step("L", self.STAY + [0, top, 0], [.62, -.78, -.12 + .1 * press], [0, -.1, -1], hip + [.55, -.75, -.35]))
        arc = np.sin(np.pi * lift) ** 1.0
        foot = mix(self.LOW, self.HIGH, lift) + [0, top + .085 * arc, .035 * arc]
        hip = c.p.P["upperleg01.R"]
        gaps.append(c.step("R", foot, mix([-.55, -.83, -.12], [-.72, -.70, -.16 + .1 * press], lift), [0, -.1, -1], hip + mix([-.45, -.85, -.3], [-.9, -.6, -.1], lift)))
        return gaps


MOVES = {"hang": HalfCrimpHang, "pullup": PullUp, "feet": QuietFeet}
