"""Blender scene in the app's colours: the climber, the wall, holds and gear, path traced."""
import math
import os
import sys

import bpy
import mathutils
import numpy as np

import body as B
import outfit as O

HERE = os.path.dirname(os.path.abspath(__file__))
sys.path.insert(0, os.path.join(HERE, "..", "wall"))


def lin(h):
    c = [int(h[i:i + 2], 16) / 255 for i in (1, 3, 5)]
    return tuple(x / 12.92 if x <= .04045 else ((x + .055) / 1.055) ** 2.4 for x in c) + (1,)


CORAL, YELLOW, TEAL, NIGHT = "#ff6d52", "#ffc62e", "#1fc0ab", "#0e0614"


class Mat:
    def __init__(self, name, color, rough=.6, **kw):
        self.m = m = bpy.data.materials.new(name)
        m.use_nodes = True
        m.cycles.emission_sampling = "NONE"               # glowing muscles are not lamps
        self.t = m.node_tree
        self.b = next(n for n in self.t.nodes if n.type == "BSDF_PRINCIPLED")
        self.set("Base Color", lin(color) if isinstance(color, str) else color)
        self.set("Roughness", rough)
        for k, v in kw.items():
            self.set(k.replace("_", " "), v)

    def set(self, name, v):
        s = self.b.inputs[name]
        if isinstance(v, bpy.types.NodeSocket):
            self.t.links.new(v, s)
        else:
            s.default_value = v

    def node(self, kind, inputs=(), **props):
        n = self.t.nodes.new("ShaderNode" + kind)
        for k, v in props.items():
            setattr(n, k, v)
        for k, v in dict(inputs).items():
            if isinstance(v, bpy.types.NodeSocket):
                self.t.links.new(v, n.inputs[k])
            else:
                n.inputs[k].default_value = v
        return n

    def bump(self, height, strength=.3, dist=.001, normal=None):
        i = {"Height": height, "Strength": strength, "Distance": dist}
        if normal:
            i["Normal"] = normal
        n = self.node("Bump", i)
        self.set("Normal", n.outputs["Normal"])
        return n.outputs["Normal"]

    def rest(self):
        """Position on the resting body, so texture stays put while it moves."""
        return self.node("Attribute", attribute_name="rest").outputs["Vector"]


def mesh(name, v, faces, mat, rest=None, smooth=True, attrs=None, sub=0):
    m = bpy.data.meshes.new(name)
    m.from_pydata(np.asarray(v).tolist(), [], [list(map(int, f)) for f in faces])
    m.polygons.foreach_set("use_smooth", [smooth] * len(m.polygons))
    if rest is not None:
        m.attributes.new("rest", "FLOAT_VECTOR", "POINT").data.foreach_set("vector", np.asarray(rest, np.float32).ravel())
    for k, a in (attrs or {}).items():
        m.attributes.new(k, "FLOAT", "POINT").data.foreach_set("value", np.asarray(a, np.float32))
    o = bpy.data.objects.new(name, m)
    if mat:
        m.materials.append(mat.m if isinstance(mat, Mat) else mat)
    bpy.context.scene.collection.objects.link(o)
    if sub:
        k = o.modifiers.new("sub", "SUBSURF")
        k.levels = k.render_levels = sub
    return o


def move(o, v):
    o.data.vertices.foreach_set("co", np.asarray(v, np.float32).ravel())
    o.data.update()


def strands(name, pts, mat, radius):
    n, k = pts.shape[:2]
    c = bpy.data.hair_curves.new(name)
    c.add_curves([k] * n)
    c.position_data.foreach_set("vector", pts.astype(np.float32).ravel())
    r = np.tile(radius * np.linspace(1, .45, k), n).astype(np.float32)
    c.attributes.new("radius", "FLOAT", "POINT").data.foreach_set("value", r)
    c.materials.append(mat)
    o = bpy.data.objects.new(name, c)
    bpy.context.scene.collection.objects.link(o)
    return o


def skin_mat():
    m = Mat("skin", (.40, .205, .135, 1), .52, Subsurface_Weight=.12, Subsurface_Scale=.012, Specular_IOR_Level=.42)
    m.set("Subsurface Radius", (1, .35, .2))
    p = m.rest()
    big = m.node("TexNoise", {"Vector": p, "Scale": 14, "Detail": 3})
    ramp = m.node("Mix", {"Factor": big.outputs["Fac"]}, data_type="RGBA")
    ramp.inputs[6].default_value, ramp.inputs[7].default_value = (.35, .165, .105, 1), (.46, .245, .165, 1)
    under = m.node("Mix", {"Factor": m.node("Attribute", attribute_name="scalp").outputs["Fac"], 6: ramp.outputs[2]}, data_type="RGBA")
    under.inputs[7].default_value = (.030, .016, .012, 1)
    m.set("Base Color", under.outputs[2])
    pores = m.node("TexNoise", {"Vector": p, "Scale": 900, "Detail": 2})
    m.bump(pores.outputs["Fac"], .10, .0006)
    return m


def cloth_mat(name, color, weave=1500, wrinkle=.35):
    m = Mat(name, color, .85, Sheen_Weight=.25, Sheen_Roughness=.5)
    p = m.rest()
    w = m.node("TexNoise", {"Vector": p, "Scale": 11, "Detail": 3, "Distortion": 1.4})
    n1 = m.bump(w.outputs["Fac"], wrinkle, .02)
    t = m.node("TexNoise", {"Vector": p, "Scale": weave, "Detail": 1})
    m.bump(t.outputs["Fac"], .25, .0008, n1)
    return m


def shoe_mat(sole):
    """Teal upper, yellow rand, dark rubber, split by height on the resting shoe."""
    m = Mat("shoe", TEAL, .55)
    z = m.node("SeparateXYZ", {"Vector": m.rest()})
    up = m.node("Math", {0: z.outputs["Z"], 1: sole}, operation="SUBTRACT")
    front = m.node("MapRange", {"Value": z.outputs["Y"], "From Min": -.10, "From Max": -.17, "To Min": .017, "To Max": .034})
    a = m.node("Math", {0: up.outputs[0], 1: front.outputs[0]}, operation="LESS_THAN")
    mix = m.node("Mix", {"Factor": a.outputs[0]}, data_type="RGBA")
    mix.inputs[6].default_value, mix.inputs[7].default_value = lin(TEAL), (.018, .013, .022, 1)
    edge = m.node("Math", {0: up.outputs[0], 1: front.outputs[0]}, operation="SUBTRACT")
    e2 = m.node("Math", {0: edge.outputs[0], 1: .0035, 2: .0018}, operation="COMPARE")
    mix2 = m.node("Mix", {"Factor": e2.outputs[0], 6: mix.outputs[2]}, data_type="RGBA")
    mix2.inputs[7].default_value = lin(YELLOW)
    m.set("Base Color", mix2.outputs[2])
    r = m.node("MapRange", {"Value": a.outputs[0], "To Min": .7, "To Max": .42})
    m.set("Roughness", r.outputs[0])
    n = m.node("TexNoise", {"Vector": m.rest(), "Scale": 700})
    m.bump(n.outputs["Fac"], .2, .0006)
    return m


class Figure:
    def __init__(self, shoes=True):
        b = self.b = B.Body(muscle=.85, light=.6)
        B.prepare(b)
        self.tank, self.shorts = O.tank(b), O.shorts(b)
        self.shoes = [O.Shoe(b, s) for s in "LR"] if shoes else []
        v = b.v
        hide = np.zeros(len(v), bool)
        f1, f2 = self.field(self.tank), self.field(self.shorts)
        hide = (f1 > .03) | (f2 > .03) | (shoes & (v[:, 2] < -.728))
        faces = [f for f in b.faces if not all(hide[i] for i in f)]
        self.used = np.unique([i for f in faces for i in f])
        at = -np.ones(len(v), int)
        at[self.used] = range(len(self.used))
        self.skin = mesh("skin", v[self.used], [[at[i] for i in f] for f in faces], skin_mat(), v[self.used], sub=2,
                         attrs={"scalp": np.clip(O.scalp(b, v[self.used]) / .12, 0, .92)})
        self.cloth = []
        for g, m in ((self.shorts, cloth_mat("shorts", "#3a2350")), (self.tank, cloth_mat("tank", CORAL))):
            r = g.shape(v)
            o = mesh("cloth", r, g.faces, m, r)
            k = o.modifiers.new("t", "SOLIDIFY")
            k.thickness, k.offset = .0022, 1
            k = o.modifiers.new("s", "SUBSURF")
            k.levels = k.render_levels = 2
            self.cloth.append((g, o))
        self.feet = [(s, mesh("shoe", s.v0, s.faces, shoe_mat(s.sole), s.v0)) for s in self.shoes]
        self.eyes()
        hm = bpy.data.materials.new("hair")
        hm.use_nodes = True
        t = hm.node_tree
        t.nodes.clear()
        h = t.nodes.new("ShaderNodeBsdfHairPrincipled")
        h.parametrization = "COLOR"
        h.inputs["Color"].default_value = (.016, .008, .006, 1)
        h.inputs["Roughness"].default_value = .38
        out = t.nodes.new("ShaderNodeOutputMaterial")
        t.links.new(h.outputs[0], out.inputs[0])
        self.hair = [strands("hair", O.hair(b), hm, .00022), strands("brow", O.brows(b), hm, .00013)]

    @staticmethod
    def field(g):
        return g.raw

    def eyes(self):
        self.eye = []
        for s in "lr":
            faces = self.b.groups[f"helper-{s}-eye"]
            ids = sorted({i for f in faces for i in f})
            v = self.b.v[ids]
            c = (v.max(0) + v.min(0)) / 2
            m = Mat("eye", (.8, .78, .76, 1), .12)
            p = m.node("VectorMath", {0: m.rest(), 1: tuple(c * [1, 0, 1])}, operation="SUBTRACT")
            q = m.node("VectorMath", {0: p.outputs[0], 1: (1, 0, 1)}, operation="MULTIPLY")
            d = m.node("VectorMath", {0: q.outputs[0]}, operation="LENGTH")
            r = m.node("ValToRGB", {"Fac": d.outputs["Value"]})
            e = r.color_ramp
            e.interpolation = "LINEAR"
            stops = [(0, (.004, .003, .003, 1)), (.0024, (.004, .003, .003, 1)), (.0028, (.09, .045, .02, 1)), (.0056, (.05, .025, .012, 1)), (.0062, (.62, .58, .56, 1))]
            while len(e.elements) < len(stops):
                e.elements.new(.5)
            scale = m.node("Math", {0: d.outputs["Value"], 1: 100}, operation="MULTIPLY")
            m.t.links.new(scale.outputs[0], r.inputs["Fac"])
            for el, (x, col) in zip(e.elements, stops):
                el.position, el.color = x * 100, col
            m.set("Base Color", r.outputs["Color"])
            at = {i: n for n, i in enumerate(ids)}
            o = mesh("eye", v, [[at[i] for i in f] for f in faces], m, v, sub=2)
            self.eye.append((o, v, f"eye.{s.upper()}"))

    def pose(self, p):
        b = self.b
        v = B.skin(b, p)
        move(self.skin, v[self.used])
        for g, o in self.cloth:
            move(o, g.shape(v))
        for s, o in self.feet:
            move(o, s.shape(b, p))
        for o, rest, k in self.eye:
            move(o, p.P[k] + (rest - b.head[k]) @ p.R[k].T)
        r = mathutils.Matrix(p.R["head"].tolist()).to_4x4()
        r.translation = p.P["head"] - p.R["head"] @ b.head["head"]
        for o in self.hair:
            o.matrix_world = r
        return v


def scene(w, h, samples=24):
    bpy.ops.wm.read_factory_settings(use_empty=True)
    s = bpy.context.scene
    s.render.engine = "CYCLES"
    s.cycles.samples = samples
    s.cycles.use_denoising = True
    s.cycles.max_bounces = 4
    s.cycles.use_light_tree = False                       # four lamps do not need sorting; a third faster
    s.cycles.use_adaptive_sampling = True
    s.cycles.adaptive_threshold = .03
    s.render.use_persistent_data = True
    s.render.resolution_x, s.render.resolution_y = w, h
    s.render.image_settings.file_format = "JPEG"
    s.render.image_settings.quality = 96
    s.view_settings.view_transform = "Standard"
    s.world = bpy.data.worlds.new("w")
    s.world.use_nodes = True
    bg = s.world.node_tree.nodes["Background"]
    bg.inputs[0].default_value, bg.inputs[1].default_value = (.30, .21, .50, 1), .38
    return s


def aim(o, at):
    o.rotation_euler = (mathutils.Vector(at) - o.location).to_track_quat("-Z", "Y").to_euler()


def lean(degrees):
    """Overhang: moves are posed with the wall upright, so the room, lights and camera lean the other way."""
    s = bpy.context.scene
    s["lean"] = float(degrees)


def leaning():
    return mathutils.Matrix.Rotation(math.radians(bpy.context.scene.get("lean", 0)), 4, "X")


def lamp(pos, at, size, power, color):
    l = bpy.data.lights.new("lamp", "AREA")
    l.shape, l.size, l.energy, l.color = "DISK", size, power, color
    o = bpy.data.objects.new("lamp", l)
    o.location = pos
    aim(o, at)
    o.matrix_world = leaning() @ mathutils.Matrix.LocRotScale(o.location, o.rotation_euler, None)
    bpy.context.scene.collection.objects.link(o)
    return o


def camera(pos, at, lens=60):
    c = bpy.data.cameras.new("cam")
    c.lens = lens
    o = bpy.data.objects.new("cam", c)
    o.location = pos
    aim(o, at)
    o.matrix_world = leaning() @ mathutils.Matrix.LocRotScale(o.location, o.rotation_euler, None)
    s = bpy.context.scene
    s.collection.objects.link(o)
    s.camera = o
    return o


def wall(y=0, tile=2.4, yaw=0):
    """The app's own purple panel, standing at y, facing the climber. Returns wall-to-world matrix."""
    m = Mat("wall", "#6a4a86", .6)
    uv = m.node("TexCoord").outputs["Object"]
    mp = m.node("Mapping", {"Vector": uv, "Scale": (1 / tile,) * 3})
    here = os.path.join(HERE, "..", "..", "static", "wall")
    c = m.node("TexImage", {"Vector": mp.outputs[0]}, image=bpy.data.images.load(os.path.join(here, "panel.webp")))
    n = m.node("TexImage", {"Vector": mp.outputs[0]}, image=bpy.data.images.load(os.path.join(here, "panel-n.webp")))
    n.image.colorspace_settings.name = "Non-Color"
    m.set("Base Color", c.outputs["Color"])
    sp = m.node("SeparateColor", {"Color": n.outputs["Color"]})
    cb = m.node("CombineColor", {"Red": sp.outputs["Red"], "Green": sp.outputs["Green"], "Blue": 1.0})
    nm = m.node("NormalMap", {"Color": cb.outputs[0], "Strength": .8})
    m.set("Normal", nm.outputs[0])
    o = mesh("wall", [[-6, -6, 0], [6, -6, 0], [6, 6, 0], [-6, 6, 0]], [[0, 1, 2, 3]], m)
    r = o.matrix_world = on_wall(y, yaw)
    return r


def on_wall(y, yaw=0):
    """Wall-to-world matrix: x right as the viewer sees it, y up, z toward the climber."""
    r = mathutils.Matrix(((-1, 0, 0), (0, 0, 1), (0, 1, 0))).to_4x4()
    r.translation = (0, y, 0)
    return mathutils.Matrix.Rotation(math.radians(yaw), 4, "Z") @ r


def rubber_floor(z):
    m = Mat("floor", "#1a0f24", .9)
    n = m.node("TexNoise", {"Vector": m.node("TexCoord").outputs["Object"], "Scale": 220})
    m.bump(n.outputs["Fac"], .3, .002)
    o = mesh("floor", [[-6, -6, z], [6, -6, z], [6, 6, z], [-6, 6, z]], [[0, 1, 2, 3]], m)
    o.matrix_world = leaning()
    return o


def rounded(name, size, at, mat, radius=.006):
    x, y, z = np.array(size) / 2
    v = [[a * x, b * y, c * z] for a in (-1, 1) for b in (-1, 1) for c in (-1, 1)]
    f = [[0, 1, 3, 2], [4, 6, 7, 5], [0, 4, 5, 1], [2, 3, 7, 6], [0, 2, 6, 4], [1, 5, 7, 3]]
    o = mesh(name, v, f, mat, smooth=False)
    o.location = at
    k = o.modifiers.new("b", "BEVEL")
    k.width, k.segments = radius, 4
    k.harden_normals = False
    return o


def wood():
    m = Mat("wood", "#caa06a", .5)
    c = m.node("TexCoord").outputs["Object"]
    mp = m.node("Mapping", {"Vector": c, "Scale": (1.2, 22, 22)})
    n = m.node("TexNoise", {"Vector": mp.outputs[0], "Scale": 3, "Detail": 5, "Distortion": .6})
    mix = m.node("Mix", {"Factor": n.outputs["Fac"]}, data_type="RGBA")
    mix.inputs[6].default_value, mix.inputs[7].default_value = (.36, .19, .08, 1), (.72, .47, .24, 1)
    m.set("Base Color", mix.outputs[2])
    m.bump(n.outputs["Fac"], .15, .001)
    return m


def hold(name, at, size, color, to_world, turn=0):
    """One of the app's sculpted holds, chalked, bolted to the wall."""
    import shapes
    out = shapes.mesh(name)
    v, f = np.asarray(out[0]), np.asarray(out[1])
    m = Mat(name, color, .55)
    n = m.node("TexNoise", {"Vector": m.node("TexCoord").outputs["Object"], "Scale": 60, "Detail": 4})
    m.bump(n.outputs["Fac"], .35, .003)
    g = m.node("NewGeometry")
    z = m.node("SeparateXYZ", {"Vector": g.outputs["Normal"]})
    k = m.node("TexNoise", {"Vector": m.node("TexCoord").outputs["Object"], "Scale": 3.5, "Detail": 6})
    a = m.node("Math", {0: z.outputs["Z"], 1: k.outputs["Fac"]}, operation="MULTIPLY")
    r = m.node("MapRange", {"Value": a.outputs[0], "From Min": .28, "From Max": .55, "To Max": .75})
    mix = m.node("Mix", {"Factor": r.outputs[0]}, data_type="RGBA")
    mix.inputs[6].default_value, mix.inputs[7].default_value = lin(color), (.72, .68, .70, 1)
    m.set("Base Color", mix.outputs[2])
    o = mesh(name, v, f, m)
    o.matrix_world = to_world @ mathutils.Matrix.Translation((at[0], at[1], 0)) @ mathutils.Matrix.Rotation(math.radians(turn), 4, "Z") @ mathutils.Matrix.Scale(size, 4)
    return o


def shoot(path):
    bpy.context.scene.render.filepath = path
    bpy.ops.render.render(write_still=True)


def tube(name, pts, radius, mat, sides=12):
    """A bendy tube through points; call again with the same object through `retube` to move it."""
    v, f = tube_shape(pts, radius, sides)
    return mesh(name, v, f, mat)


def tube_shape(pts, radius, sides=12):
    pts = np.asarray(pts, float)
    d = np.gradient(pts, axis=0)
    d /= np.linalg.norm(d, axis=1, keepdims=True)
    ref = np.array([0, 0, 1.]) if abs(d[0][2]) < .9 else np.array([1., 0, 0])
    v = []
    for q, t in zip(pts, d):
        a = np.cross(t, ref)
        a /= np.linalg.norm(a)
        ref = np.cross(a, t)
        for k in range(sides):
            w = 2 * np.pi * k / sides
            v.append(q + radius * (np.cos(w) * a + np.sin(w) * ref))
    n = len(pts)
    f = [[i * sides + k, i * sides + (k + 1) % sides, (i + 1) * sides + (k + 1) % sides, (i + 1) * sides + k] for i in range(n - 1) for k in range(sides)]
    f += [list(range(sides))[::-1], [(n - 1) * sides + k for k in range(sides)]]
    return np.array(v), f


def drum(name, radius, depth, mat, bevel=.006):
    """A weight plate or dumbbell head, axis along x."""
    a = np.linspace(0, 2 * np.pi, 49)[:-1]
    v = [[x, radius * np.cos(q), radius * np.sin(q)] for x in (-depth / 2, depth / 2) for q in a]
    n = len(a)
    f = [[i, (i + 1) % n, n + (i + 1) % n, n + i] for i in range(n)] + [list(range(n)), list(range(n, 2 * n))[::-1]]
    o = mesh(name, v, f, mat, smooth=False)
    k = o.modifiers.new("b", "BEVEL")
    k.width, k.segments, k.limit_method = bevel, 3, "ANGLE"
    return o


def place(o, at, rot=np.eye(3)):
    m = mathutils.Matrix(np.asarray(rot, float).tolist()).to_4x4()
    m.translation = np.asarray(at, float).tolist()
    o.matrix_world = m
