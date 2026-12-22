"""Read the muscles and bones out of the Z-Anatomy files into one pickle, the first step before atlas.py.

    ATLAS=folder v/bin/python tools/figure/atlas_export.py

`folder` holds Z-Anatomy's MuscularSystem100.blend and SkeletalSystem100.blend; all.pkl is written next to them.
"""
import os
import pickle
import re

import bpy
import numpy as np

HERE = os.environ.get("ATLAS", "/tmp/w/atlas")
LABEL = re.compile(r"\.(o|e)\d*[lr]?$|\.[ijst]$")                    # origins, insertions and name tags
OUTLINE = re.compile(r"^\(|crest|surface|border")

out = {}
for system in ("MuscularSystem100", "SkeletalSystem100"):
    bpy.ops.wm.open_mainfile(filepath=f"{HERE}/{system}.blend")
    for o in bpy.data.objects:
        if o.type != "MESH" or len(o.data.polygons) < 40 or LABEL.search(o.name) or system[0] == "S" and OUTLINE.search(o.name):
            continue
        parents, q = [], o.parent
        while q:
            parents.append(q.name)
            q = q.parent
        v = np.empty(len(o.data.vertices) * 3, np.float32)
        o.data.vertices.foreach_get("co", v)
        m = np.array(o.matrix_world)
        out[o.name] = {
            "v": v.reshape(-1, 3) @ m[:3, :3].T + m[:3, 3], "f": [list(p.vertices) for p in o.data.polygons], "par": parents, "sys": system[0],
            "mods": [k.type for k in o.modifiers], "mats": [x.name for x in o.data.materials if x], "mi": np.array([p.material_index for p in o.data.polygons], np.int8),
        }
with open(f"{HERE}/all.pkl", "wb") as f:
    pickle.dump(out, f)
print(len(out), "parts")
