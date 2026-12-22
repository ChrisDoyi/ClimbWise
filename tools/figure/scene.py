"""Blender helpers in the app's colours: materials, lamps, camera, holds and gear, path traced."""
import math
import os
import sys

import bpy
import mathutils
import numpy as np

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


def on_wall(y, yaw=0):
    """Wall-to-world matrix: x right as the viewer sees it, y up, z toward the climber."""
    r = mathutils.Matrix(((-1, 0, 0), (0, 0, 1), (0, 1, 0))).to_4x4()
    r.translation = (0, y, 0)
    return mathutils.Matrix.Rotation(math.radians(yaw), 4, "Z") @ r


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
