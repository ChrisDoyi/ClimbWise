"""Quick contact sheet: python look.py OUT name[:view][@t,t] ...  Low quality, one process for many moves."""
import os
import sys

sys.path.insert(0, os.path.dirname(os.path.abspath(__file__)))
import bpy  # noqa: E402
import catalog  # noqa: E402
import scene as S  # noqa: E402
from PIL import Image  # noqa: E402

out, scale = sys.argv[1], float(os.environ.get("SCALE", .45))
S.scene(600, 800, int(os.environ.get("SAMPLES", 5)))
figures, tiles = {}, []
for job in sys.argv[2:]:
    name, _, times = job.partition("@")
    name, _, view = name.partition(":")
    M = catalog.MOVES[name]
    if M.shoes not in figures:
        before = set(bpy.data.objects)
        f = S.Figure(M.shoes)
        figures[M.shoes] = f, set(bpy.data.objects) - before
    for k, (_, os_) in figures.items():
        for o in os_:
            o.hide_render = k != M.shoes
    keep = set().union(*(o for _, o in figures.values()))
    m = M(figures[M.shoes][0])
    S.lean(getattr(M, "LEAN", 0))
    m.set()
    pos, at, lens, size = M.views[view or "main"]
    S.camera(pos, at, lens)
    s = bpy.context.scene
    s.render.resolution_x, s.render.resolution_y = (int(x * scale) // 2 * 2 for x in size)
    for t in [float(x) for x in times.split(",")] if times else [0, M.last / 40, M.last / 20]:
        g = m.pose(t)
        if max(g or [0]) > .002:
            print("SHORT", name, t, [round(float(x), 3) for x in g])
        m.f.pose(m.c.p)
        m.after()
        S.shoot(f"/tmp/look{os.getpid()}.jpg")
        tiles.append(Image.open(f"/tmp/look{os.getpid()}.jpg").copy())
    for o in set(bpy.data.objects) - keep:
        bpy.data.objects.remove(o)
W = 1950
rows, x, y, h = [], 0, 0, 0
for t in tiles:
    if x + t.width > W:
        x, y, h = 0, y + h + 6, 0
    rows.append((t, x, y))
    x, h = x + t.width + 6, max(h, t.height)
sheet = Image.new("RGB", (W, y + h))
for t, x, y in rows:
    sheet.paste(t, (x, y))
sheet.save(out)
print("sheet", sheet.size)
