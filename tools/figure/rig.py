"""Pose the climber in climbing terms: where hands and feet go, how fingers curl, what the shoulder blades do."""
import numpy as np

from body import Pose, axis_rot, frame, swing, unit

UP, FRONT = np.array([0, 0, 1.]), np.array([0, -1., 0])


def twist_about(rot, axis):
    """How far `rot` turns about `axis`, in degrees."""
    from scipy.spatial.transform import Rotation
    q = Rotation.from_matrix(rot).as_quat()
    a = np.degrees(2 * np.arctan2(q[:3] @ unit(axis), q[3]))
    return (a + 180) % 360 - 180


class Climber:
    def __init__(self, body):
        b = self.b = body
        h = b.head
        self.hand, self.crimps = {}, {}
        for s in "LR":
            along = unit(h[f"finger3-1.{s}"] - h[f"wrist.{s}"])
            across = unit(h[f"finger2-1.{s}"] - h[f"finger5-1.{s}"])        # little finger to index
            palm = unit(np.cross(along, across)) * (1 if s == "L" else -1)
            self.hand[s] = dict(along=along, palm=palm, across=across, flex=unit(np.cross(along, palm)))
        self.rest_curl = {}
        for s in "LR":
            H = self.hand[s]
            for f in "2345":
                prev = H["along"]
                for j in "123":
                    k = f"finger{f}-{j}.{s}"
                    d = b.tail[k] - h[k]
                    d = unit(d - H["flex"] * (d @ H["flex"]))
                    self.rest_curl[k] = np.degrees(np.arctan2(np.cross(prev, d) @ H["flex"], prev @ d))
                    prev = d

    def start(self, root=(0, 0, 0), pitch=0, yaw=0, roll=0):
        r = axis_rot(UP, yaw) @ axis_rot([1, 0, 0], pitch) @ axis_rot([0, 1, 0], roll)
        self.p = Pose(self.b, root, r)
        return self

    def spine(self, bend=0, side=0, turn=0, neck=0, nod=0, look=0, tilt=0):
        """bend > 0 rounds forward, side > 0 leans to the climber's left, turn > 0 turns left."""
        p = self.p
        for k, a in (("spine05", .15), ("spine04", .25), ("spine03", .25), ("spine02", .2), ("spine01", .15)):
            p.loc[k] = axis_rot(UP, turn * a) @ axis_rot([0, 1, 0], side * a) @ axis_rot([1, 0, 0], bend * a)
        for k in ("neck01", "neck02", "neck03"):
            p.loc[k] = axis_rot(UP, look * .2) @ axis_rot([1, 0, 0], neck / 3) @ axis_rot([0, 1, 0], tilt * .2)
        p.loc["head"] = axis_rot(UP, look * .4) @ axis_rot([1, 0, 0], nod) @ axis_rot([0, 1, 0], tilt * .4)

    def shoulder(self, s, lift=0, forward=0, cup=0):
        """lift raises the collarbone, forward draws the blade round the ribs, cup turns the socket up."""
        m = 1 if s == "L" else -1
        self.p.loc[f"clavicle.{s}"] = axis_rot(UP, -forward * m) @ axis_rot([0, 1, 0], -lift * m)
        self.p.loc[f"shoulder01.{s}"] = axis_rot([0, 1, 0], -cup * m)

    def fingers(self, s, curls, spread=0, thumb=(0, 0, 0)):
        """curls: absolute bends of knuckle, middle and end joint, one triple for all or one per finger."""
        H, p = self.hand[s], self.p
        curls = np.broadcast_to(np.asarray(curls, float), (4, 3))
        for f, c in zip("2345", curls):
            for j, a in zip("123", c):
                k = f"finger{f}-{j}.{s}"
                p.loc[k] = axis_rot(H["flex"], a - self.rest_curl[k])
        for i, f in enumerate("2345"):                               # close the rest pose's gaps between fingers
            k = f"finger{f}-1.{s}"
            d = self.b.tail[k] - self.b.head[k]
            now = np.degrees(np.arctan2(np.cross(H["along"], d) @ H["palm"], H["along"] @ d))
            want = np.sign(np.cross(H["along"], H["across"]) @ H["palm"]) * spread * (1.5 - i)
            turn = axis_rot(H["palm"], want - now)
            p.loc[k] = p.loc[k] @ turn
            for j in "23":                                           # every joint of a finger bends about the same line
                k = f"finger{f}-{j}.{s}"
                p.loc[k] = turn.T @ p.loc[k] @ turn
        opp, swing_in, bend = thumb
        t = unit(self.b.tail[f"finger1-1.{s}"] - self.b.head[f"finger1-1.{s}"])
        n = unit(np.cross(t, H["palm"]))
        p.loc[f"finger1-1.{s}"] = axis_rot(H["along"], (opp if s == "R" else -opp)) @ axis_rot(H["palm"], (swing_in if s == "R" else -swing_in))
        for j, a in (("2", bend * .5), ("3", bend)):
            p.loc[f"finger1-{j}.{s}"] = axis_rot(n, a)

    def reach(self, s, along, palm, elbow, wrist=None, contact=None, point=None):
        """Put the hand so its fingers point `along` and its palm faces `palm`. Give either the wrist
        position, or `contact` (function of the solved pose giving a hand point) and where that `point` goes."""
        p, H, b = self.p, self.hand[s], self.b
        rw = frame(along, palm) @ frame(H["along"], H["palm"]).T
        p.rot[f"wrist.{s}"] = rw
        p.solve()
        if wrist is None:
            wrist = np.asarray(point) - (contact(p) - p.P[f"wrist.{s}"])
        names = [f"upperarm01.{s}"], [f"lowerarm01.{s}"], f"wrist.{s}"
        a, mid, hand, side = p.limb(*names, wrist, elbow)
        self.gap, self.extent = p.miss, p.extent
        h = b.head
        up0, lo0 = h[f"lowerarm01.{s}"] - h[f"upperarm01.{s}"], h[f"wrist.{s}"] - h[f"lowerarm01.{s}"]
        ax = h[f"wrist.{s}"] - h[f"upperarm01.{s}"]
        side0 = unit(up0 - unit(ax) * (up0 @ unit(ax)))
        ru = frame(mid - a, side) @ frame(up0, side0).T
        rl = frame(hand - mid, side) @ frame(lo0, side0).T
        parent = p.R[f"shoulder01.{s}"]
        # let the shoulder end of the arm carry part of the twist, the elbow end all of it
        t = twist_about(ru @ (swing(parent @ up0, ru @ up0) @ parent).T, mid - a)
        p.rot[f"upperarm01.{s}"] = axis_rot(mid - a, -t * .45) @ ru
        p.rot[f"upperarm02.{s}"] = ru
        tw = twist_about(rw @ (swing(rl @ H["along"], rw @ H["along"]) @ rl).T, hand - mid)
        p.rot[f"lowerarm01.{s}"] = axis_rot(hand - mid, tw * .15) @ rl
        p.rot[f"lowerarm02.{s}"] = axis_rot(hand - mid, tw * .65) @ rl
        p.solve()
        return self.gap

    def leg(self, s, ankle, knee, toes=FRONT, sole=-UP, toe_bend=0):
        """`toes` is where the foot points, `sole` where its underside faces."""
        p, b, h = self.p, self.b, self.b.head
        up0, lo0 = h[f"lowerleg01.{s}"] - h[f"upperleg01.{s}"], h[f"foot.{s}"] - h[f"lowerleg01.{s}"]
        a, mid, foot, side = p.limb([f"upperleg01.{s}"], [f"lowerleg01.{s}"], f"foot.{s}", ankle, knee)
        self.gap = p.miss
        side0 = unit(FRONT - unit(up0) * (FRONT @ unit(up0)))
        side1 = unit(FRONT - unit(lo0) * (FRONT @ unit(lo0)))
        ru = frame(mid - a, side) @ frame(up0, side0).T
        rl = frame(foot - mid, side) @ frame(lo0, side1).T
        parent = p.R[f"pelvis.{s}"]
        t = twist_about(ru @ (swing(parent @ up0, ru @ up0) @ parent).T, mid - a)
        p.rot[f"upperleg01.{s}"] = axis_rot(mid - a, -t * .5) @ ru
        p.rot[f"upperleg02.{s}"] = ru
        heel_toe = h[f"toe2-1.{s}"] - h[f"foot.{s}"]
        flat = unit([heel_toe[0], heel_toe[1], 0])
        rf = frame(toes, -np.asarray(sole, float)) @ frame(flat, UP).T
        tw = twist_about(rf @ (swing(rl @ flat, rf @ flat) @ rl).T, foot - mid)
        p.rot[f"lowerleg01.{s}"] = rl
        p.rot[f"lowerleg02.{s}"] = axis_rot(foot - mid, np.clip(tw, -30, 30) * .4) @ rl
        p.rot[f"foot.{s}"] = rf
        for n in "12345":
            p.loc[f"toe{n}-1.{s}"] = axis_rot([1, 0, 0], -toe_bend)
        p.solve()
        return self.gap

    def step(self, s, point, toes, sole, knee, press=.012):
        """Stand the inside edge of the big toe on `point`."""
        b, h = self.b, self.b.head
        flat = h[f"toe2-1.{s}"] - h[f"foot.{s}"]
        rf = frame(toes, -np.asarray(sole, float)) @ frame([flat[0], flat[1], 0], UP).T
        big = b.tail[f"toe1-2.{s}"] * 1.0
        big[1] += .024
        big[2] = b.v[b.has][:, 2].min() - .004 + press * 0
        big[0] -= (.008 if s == "L" else -.008)
        return self.leg(s, np.asarray(point) - rf @ (big - h[f"foot.{s}"]), knee, toes, sole)

    def wrap_thumb(self, s, axis, centre, radius, under):
        """Bend the thumb round a bar; `centre` and `axis` in world space for the current pose."""
        from scipy.optimize import least_squares
        p, b = self.p, self.b
        names = [f"finger1-{j}.{s}" for j in "123"]
        rest = {k: p.loc[k] for k in names}
        axis, under = unit(axis), unit(under)
        ax = [unit(b.tail[k] - b.head[k]) for k in names]
        side = unit(np.cross(ax[0], self.hand[s]["palm"]))
        up = np.cross(side, ax[0])

        def put(q):
            p.loc[names[0]] = axis_rot(up, q[0]) @ axis_rot(side, q[1]) @ axis_rot(ax[0], q[4])
            p.loc[names[1]] = axis_rot(side, q[2])
            p.loc[names[2]] = axis_rot(side, q[3])
            p.solve()

        def miss(q):
            put(q)
            out = []
            pts = [p.P[names[1]], p.P[names[2]], (p.P[names[2]] + p.tail(names[2])) / 2, p.tail(names[2])]
            for i, x in enumerate(pts):
                d = x - centre
                d = d - axis * (d @ axis)
                r = np.linalg.norm(d)
                out.append((r - radius) * 1000 * (1 if i else .3))
            out.append((1 - unit(d) @ under) * 6)
            return np.r_[out, q * .03]
        r = least_squares(miss, np.zeros(5), bounds=(-75, 75), diff_step=.01, max_nfev=60)
        put(r.x)
        return {k: p.loc[k] for k in names}

    def tuck_thumb(self, s):
        """Let the thumb rest along the index finger."""
        from scipy.optimize import least_squares
        p, b, H = self.p, self.b, self.hand[s]
        names = [f"finger1-{j}.{s}" for j in "123"]
        ax = [unit(b.tail[k] - b.head[k]) for k in names]
        side = unit(np.cross(ax[0], H["palm"]))
        up = np.cross(side, ax[0])

        def put(q):
            p.loc[names[0]] = axis_rot(up, q[0]) @ axis_rot(side, q[1])
            p.loc[names[1]], p.loc[names[2]] = axis_rot(side, q[2]), axis_rot(side, q[3])
            p.solve()

        def miss(q):
            put(q)
            k = f"finger2-1.{s}"
            r = p.R[f"wrist.{s}"]
            goal = p.P[k] + (p.tail(k) - p.P[k]) * .45 + r @ (H["across"] * .017 + H["palm"] * .010)
            return np.r_[(p.tail(names[2]) - goal) * 1000, (q - [0, 0, 8, 12]) * .05]
        put(least_squares(miss, np.zeros(4), bounds=(-60, 60), diff_step=.01, max_nfev=40).x)
        return {k: p.loc[k] for k in names}

    def crimp(self, s, middle=(8, 90, 0), thumb=(0, 0, 0)):
        """Half crimp: every fingertip lands on the same edge although the fingers differ in length."""
        if s in self.crimps:
            self.p.loc.update(self.crimps[s])
            return
        from scipy.optimize import least_squares
        H, b = self.hand[s], self.b

        def tip(f, a):
            v, turn, at = np.zeros(2), 0, b.head[f"finger{f}-1.{s}"] - b.head[f"finger3-1.{s}"]
            v += [at @ H["along"], at @ H["palm"]]
            for j, x in zip("123", a):
                k = f"finger{f}-{j}.{s}"
                turn += np.radians(x)
                v += np.linalg.norm(b.tail[k] - b.head[k]) * np.array([np.cos(turn), np.sin(turn)])
            return v, turn
        goal, _ = tip("3", middle)
        out = []
        for f in "2345":
            r = least_squares(lambda q: np.r_[(tip(f, [q[0], q[1], middle[2]])[0] - goal) * [1000, 40], (q - middle[:2]) * .02], middle[:2], bounds=([-25, 40], [70, 115]))
            out.append([*r.x, middle[2]])
        self.fingers(s, out, thumb=thumb)
        self.p.solve()
        self.tuck_thumb(s)
        self.crimps[s] = {k: r for k, r in self.p.loc.items() if k.startswith("finger") and k.endswith(s)}
