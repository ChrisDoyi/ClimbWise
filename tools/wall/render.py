"""Bake climbing holds into relightable tiles with Blender's path tracer.

    python -m venv v && v/bin/pip install bpy scikit-image scipy pillow
    v/bin/python tools/wall/render.py static/wall [jug sloper ...]

Each hold becomes one grey 4x4 atlas. static/wall.js mixes the light tiles by where the lamp is,
so shadows and bounce light are path traced but the light still moves:
    light 0..5 (60 degrees apart, from the right, counter-clockwise), sky light, alpha,
    normal x, normal y, height, chalk, metal, grain, two empty
"""
import math
import os
import sys
import tempfile

import bpy
import numpy as np
from PIL import Image

sys.path.insert(0, os.path.dirname(os.path.abspath(__file__)))
import shapes  # noqa: E402

TILE, OVER, SPAN = 448, 2, 3.1   # pixels per tile, oversampling, scene units across a tile
SAMPLES = int(os.environ.get("SAMPLES", 48))
ELEV = math.radians(38)
SUN = 1.0


def reset():
    bpy.ops.wm.read_factory_settings(use_empty=True)
    s = bpy.context.scene
    s.render.engine = "CYCLES"
    s.cycles.device = "CPU"
    s.cycles.samples = SAMPLES
    s.cycles.use_denoising = True
    s.cycles.max_bounces = 5
    s.cycles.pixel_filter_type = "BLACKMAN_HARRIS"
    s.render.resolution_x = s.render.resolution_y = TILE * OVER
    s.render.image_settings.file_format = "OPEN_EXR"
    s.render.image_settings.color_mode = "RGBA"
    s.render.image_settings.color_depth = "32"
    s.view_settings.view_transform = "Raw"
    cam = bpy.data.cameras.new("cam")
    cam.type, cam.ortho_scale = "ORTHO", SPAN
    o = bpy.data.objects.new("cam", cam)
    o.location = (0, 0, 5)
    s.collection.objects.link(o)
    s.camera = o
    s.world = bpy.data.worlds.new("w")
    s.world.use_nodes = True
    return s


def add_mesh(name, v, f, smooth=True):
    m = bpy.data.meshes.new(name)
    m.vertices.add(len(v))
    m.vertices.foreach_set("co", np.asarray(v, np.float32).ravel())
    m.loops.add(f.size)
    m.loops.foreach_set("vertex_index", f.ravel().astype(np.int32))
    m.polygons.add(len(f))
    m.polygons.foreach_set("loop_start", np.arange(0, f.size, 3, dtype=np.int32))
    m.update(calc_edges=True)
    if smooth:
        m.shade_smooth()
    o = bpy.data.objects.new(name, m)
    bpy.context.scene.collection.objects.link(o)
    return o


class Nodes:
    """Tiny helper: nodes.add('ShaderNodeX', input=value or socket)."""

    def __init__(self, name):
        self.mat = bpy.data.materials.new(name)
        self.mat.use_nodes = True
        self.t = self.mat.node_tree
        self.t.nodes.clear()

    def add(self, kind, inputs=None, **props):
        n = self.t.nodes.new(kind)
        for k, v in props.items():
            setattr(n, k, v)
        for k, v in (inputs or {}).items():
            s = n.inputs[k]
            if isinstance(v, bpy.types.NodeSocket):
                self.t.links.new(v, s)
            else:
                s.default_value = v
        return n

    def math(self, op, a, b=0.0):
        return self.add("ShaderNodeMath", {0: a, 1: b}, operation=op).outputs[0]

    def ramp(self, v, lo, hi):
        return self.add("ShaderNodeMapRange", {"Value": v, "From Min": lo, "From Max": hi}).outputs[0]

    def done(self, shader):
        self.add("ShaderNodeOutputMaterial", {"Surface": shader})
        return self.mat


def surface(kind, emit=None):
    """Diffuse material for the light passes, or an emission material that writes one data channel."""
    n = Nodes(f"{kind}-{emit}")
    co = n.add("ShaderNodeTexCoord").outputs["Object"]
    geo = n.add("ShaderNodeNewGeometry")

    def tex(scale, detail=4, rough=.55):
        return n.add("ShaderNodeTexNoise", {"Vector": co, "Scale": scale, "Detail": detail, "Roughness": rough}).outputs[0]

    normal = geo.outputs["Normal"]
    grain = tex(60, 3)
    if kind == "hold":
        # Cast polyurethane: sand grain, a few air bubbles, faint brush marks from shaping the foam.
        pores = n.add("ShaderNodeTexVoronoi", {"Vector": co, "Scale": 34.0}).outputs["Distance"]
        pore = n.math("MULTIPLY", n.ramp(pores, .10, .22), n.ramp(tex(5), .35, .52))
        h = n.math("ADD", n.math("MULTIPLY", tex(95, 2), .5), n.math("MULTIPLY", grain, .35))
        h = n.math("ADD", h, n.math("MULTIPLY", pore, .35))
        h = n.math("ADD", h, n.math("MULTIPLY", tex(14, 5), .8))
        normal = n.add("ShaderNodeBump", {"Height": h, "Strength": .75, "Distance": .022}).outputs[0]
    elif kind == "wood":
        stretch = n.add("ShaderNodeMapping", {"Vector": co, "Scale": (1.2, 11, 1.2), "Rotation": (0, 0, .25)}).outputs[0]
        rings = n.add("ShaderNodeTexNoise", {"Vector": stretch, "Scale": 2.2, "Detail": 7, "Roughness": .62, "Distortion": .8}).outputs[0]
        grain = rings
        normal = n.add("ShaderNodeBump", {"Height": rings, "Strength": .35, "Distance": .012}).outputs[0]
    if emit is None:
        # .62 keeps some light bouncing inside pockets without washing them out
        a = .62 if kind != "metal" else .5
        return n.done(n.add("ShaderNodeBsdfDiffuse", {"Color": (a, a, a, 1), "Normal": normal}).outputs[0])
    if emit == "normal":
        half = n.add("ShaderNodeVectorMath", {0: normal, 1: (.5, .5, .5)}, operation="MULTIPLY_ADD")
        half.inputs[2].default_value = (.5, .5, .5)
        value = half.outputs[0]
    elif emit == "data":   # red: height, green: chalk, blue: grain
        z = n.math("MULTIPLY", n.add("ShaderNodeSeparateXYZ", {0: geo.outputs["Position"]}).outputs[2], 1.0)
        up = n.add("ShaderNodeSeparateXYZ", {0: geo.outputs["Normal"]}).outputs[1]
        ao = n.add("ShaderNodeAmbientOcclusion", {"Distance": .5}, samples=16).outputs["AO"]
        # Hands leave chalk on what faces up and inside edges and pockets; it cakes in patches.
        where = n.math("ADD", n.ramp(up, .05, .75), n.math("MULTIPLY", n.ramp(ao, .95, .45), .8))
        patch = n.math("ADD", n.math("MULTIPLY", tex(4.5, 6, .7), 1.0), n.math("MULTIPLY", tex(48, 3), .45))
        chalk = n.math("MULTIPLY", n.ramp(n.math("ADD", n.math("MULTIPLY", where, .55), patch), .85, 1.35), 1.0)
        if kind != "hold":
            chalk = n.math("MULTIPLY", chalk, .25 if kind == "wood" else 0.0)
        value = n.add("ShaderNodeCombineXYZ", {0: z, 1: chalk, 2: grain}).outputs[0]
    else:                  # red: alpha, green: metal
        flag = {"hold": (1, 0, 0, 1), "wood": (1, 0, 0, 1), "metal": (1, 1, 0, 1), "wall": (0, 0, 0, 1)}[kind]
        return n.done(n.add("ShaderNodeEmission", {"Color": flag}).outputs[0])
    return n.done(n.add("ShaderNodeEmission", {"Color": value}).outputs[0])


def bolt_mesh(x, y, z, r=.105):
    """A cap screw with a hex socket, sitting on a washer."""
    def tube(rings, sides=48, hexed=()):
        v, f = [], []
        for i, (rad, h) in enumerate(rings):
            for k in range(sides):
                a = 2 * math.pi * k / sides
                q = rad
                if i in hexed:
                    s = (a + math.pi / 6) % (math.pi / 3) - math.pi / 6
                    q = rad / math.cos(s)
                v.append((x + q * math.cos(a), y + q * math.sin(a), z + h))
        for i in range(len(rings) - 1):
            for k in range(sides):
                a, b = i * sides + k, i * sides + (k + 1) % sides
                f += [(a, b, b + sides), (a, b + sides, a + sides)]
        return np.array(v), np.array(f)
    return [tube([(.142, 0), (.142, .018), (.134, .024), (r * .9, .024)]),
            tube([(r, .0), (r, .10), (r * .93, .115), (.066, .115), (.058, .108), (.058, .03), (.001, .02)], hexed=(3, 4, 5))]


def light(scene, i):
    for o in [o for o in scene.objects if o.type == "LIGHT"]:
        bpy.data.objects.remove(o)
    bg = scene.world.node_tree.nodes["Background"]
    if i == 6:
        bg.inputs[0].default_value, bg.inputs[1].default_value = (1, 1, 1, 1), 1.0
        return
    bg.inputs[1].default_value = 0
    sun = bpy.data.lights.new("sun", "SUN")
    sun.energy, sun.angle = math.pi * SUN, math.radians(7)
    o = bpy.data.objects.new("sun", sun)
    az = i * math.pi / 3
    o.rotation_euler = (0, math.pi / 2 - ELEV, az)
    scene.collection.objects.link(o)


def shoot(scene, samples=None, denoise=True):
    scene.cycles.samples = samples or SAMPLES
    scene.cycles.use_denoising = denoise
    path = os.path.join(tempfile.gettempdir(), f"wall-{os.getpid()}.exr")
    scene.render.filepath = path
    bpy.ops.render.render(write_still=True)
    img = bpy.data.images.load(path)
    a = np.array(img.pixels[:], np.float32).reshape(TILE * OVER, TILE * OVER, 4)[::-1, :, :3]
    bpy.data.images.remove(img)
    return a.reshape(TILE, OVER, TILE, OVER, 3).mean((1, 3))


def bake(name, out):
    scene = reset()
    v, f, bolt = shapes.mesh(name)
    wood = name == "volume"
    parts = [(add_mesh(name, v, f, not wood), "wood" if wood else "hold")]
    if bolt:
        for bv, bf in bolt_mesh(*bolt):
            o = add_mesh("bolt", bv, bf, False)
            parts.append((o, "metal"))
    s = SPAN * 2
    parts.append((add_mesh("wall", np.array([(-s, -s, 0), (s, -s, 0), (s, s, 0), (-s, s, 0)]), np.array([(0, 1, 2), (0, 2, 3)]), False), "wall"))

    def dress(emit):
        for o, kind in parts:
            o.data.materials.clear()
            o.data.materials.append(surface(kind, emit))

    dress(None)
    tiles = []
    for i in range(7):
        light(scene, i)
        a = shoot(scene)[..., 0]
        # 1.0 is what the bare wall gets from this light
        tiles.append(a / np.median(np.concatenate([a[:6].ravel(), a[-6:].ravel()])))
    bpy.context.scene.world.node_tree.nodes["Background"].inputs[1].default_value = 0
    dress("mask")
    mask = shoot(scene, 16, False)
    dress("normal")
    normal = shoot(scene, 24, False)
    dress("data")
    data = shoot(scene, 32, False)
    alpha = mask[..., 0]
    # sqrt keeps detail in the shadows; lit slopes go up to 1.75x the flat wall
    lights = [np.sqrt(np.clip(t / 1.75, 0, 1)) for t in tiles]
    grid = lights + [alpha, normal[..., 0], normal[..., 1], data[..., 0], data[..., 1] * alpha, mask[..., 1], data[..., 2],
                     np.zeros_like(alpha), np.zeros_like(alpha)]
    atlas = np.concatenate([np.concatenate(grid[r * 4:r * 4 + 4], 1) for r in range(4)], 0)
    img = Image.fromarray((np.clip(atlas, 0, 1) * 255 + .5).astype(np.uint8), "L")
    os.makedirs(out, exist_ok=True)
    img.save(os.path.join(out, name + ".webp"), quality=80, method=6)
    print(name, len(f), "faces", os.path.getsize(os.path.join(out, name + ".webp")) // 1024, "KB", flush=True)


if __name__ == "__main__":
    for shape in sys.argv[2:] or shapes.SHAPES:
        bake(shape, sys.argv[1])
