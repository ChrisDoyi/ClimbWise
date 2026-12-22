"""Score attempt.find_contacts against hand-labelled hold usage from "The Way Up" dataset.

The Way Up (Zenodo record 15196867, CC BY 4.0, arXiv 2505.12854): 22 videos of different
climbers on two routes, with every hand/foot hold contact labelled by frame. The data is
~21 GB and is NOT in this repo. Download/extract the small mp4s, *_routeAnnotation.json,
*_holdUsage.csv and *_bolt_holes.json into a folder, then:

    python eval/cache_twu_pose.py <folder>      # once: MediaPipe pose -> *_pose.npz next to each clip
    python eval/eval_twu.py <folder>             # score (fast, re-run after tuning)

Metrics per limb type (hands, feet):
  * pairs: did we find each (limb, hold) the climber used? precision / recall / F1
  * frames: on sampled frames, is the limb on the right hold? recall over labelled contact
    frames, precision over frames where we claim a contact.
"""
from __future__ import annotations

import csv
import glob
import json
import os
import re
import sys
from pathlib import Path

import numpy as np

sys.path.insert(0, str(Path(__file__).resolve().parents[1]))
import attempt  # noqa: E402
from analyze import Hold  # noqa: E402

FPS = 25.0
LIMB = {"lh": "left_hand", "rh": "right_hand", "lf": "left_foot", "rf": "right_foot"}


def load_holds(path: str) -> list[Hold]:
    holds = []
    for i, h in enumerate(json.load(open(path))["holds"]):
        x1, y1 = h["topLeftCorner"]["x"], h["topLeftCorner"]["y"]
        x2, y2 = h["bottomRightCorner"]["x"], h["bottomRightCorner"]["y"]
        holds.append(Hold(i, (x1 + x2) / 2, (y1 + y2) / 2, float((x2 - x1) * (y2 - y1)), 0, 1, 0, "jug",
                          role="foot" if h.get("isFoothold") else "hand",
                          contour=[[x1, y1], [x2, y1], [x2, y2], [x1, y2]]))
    return holds


def px_per_cm(path: str) -> float:
    b = json.load(open(path))
    img, world = np.array(b["img_coords"]), np.array(b["world_coords"])[:, :2]
    d_img = np.hypot(*(img[1] - img[0])) + np.hypot(*(img[3] - img[2]))
    d_world = np.hypot(*(world[1] - world[0])) + np.hypot(*(world[3] - world[2]))
    return float(d_img / d_world)


def load_truth(path: str) -> list[tuple[str, int, float, float]]:
    rows = []
    with open(path) as f:
        for i, r in enumerate(csv.reader(f)):
            if i == 0 or not r:
                continue
            m = re.match(r"\s*([lr][hf])\s*(\w+)", r[0])
            if not m or not m.group(2).isdigit():
                continue          # 'w' = smearing on the wall, no hold
            rows.append((LIMB[m.group(1)], int(m.group(2)), int(r[1]) / FPS, int(r[2]) / FPS))
    return rows


def score_clip(clip: str) -> dict:
    base = clip[:-4]
    holds = load_holds(base + "_routeAnnotation.json")
    ppc = px_per_cm(base + "_bolt_holes.json")
    pose = np.load(base + "_pose.npz")
    frames = [attempt.Frame(round(i / FPS, 3), kp) for i, kp in zip(pose["frame"], pose["kp"])]
    pred = attempt.find_contacts(frames, holds, ppc)
    truth = load_truth(base + "_holdUsage.csv")
    out = {}
    for kind in ("hand", "foot"):
        T = [t for t in truth if t[0].endswith(kind)]
        P = [p for p in pred if p.limb.endswith(kind)]
        tp_pairs, pp_pairs = {(t[0], t[1]) for t in T}, {(p.limb, p.hold) for p in P}
        hit = len(tp_pairs & pp_pairs)
        # frame level on the sampled frames
        f_hit = f_true = f_claim = f_claim_ok = 0
        for fr in frames:
            for limb in {t[0] for t in T} | {p.limb for p in P} or set():
                gt = {t[1] for t in T if t[0] == limb and t[2] <= fr.t <= t[3]}
                pr = {p.hold for p in P if p.limb == limb and p.t0 <= fr.t <= p.t1}
                if gt:
                    f_true += 1
                    f_hit += bool(gt & pr)
                if pr:
                    f_claim += 1
                    f_claim_ok += bool(gt & pr)
        out[kind] = dict(pairs_true=len(tp_pairs), pairs_pred=len(pp_pairs), pairs_hit=hit,
                         f_true=f_true, f_hit=f_hit, f_claim=f_claim, f_claim_ok=f_claim_ok)
    return out


def main(folder: str) -> dict:
    clips = sorted(c for c in glob.glob(os.path.join(folder, "p*", "*.mp4")) if not c.endswith("_large.mp4")
                   and os.path.exists(c[:-4] + "_pose.npz"))
    tot = {k: dict.fromkeys(("pairs_true", "pairs_pred", "pairs_hit", "f_true", "f_hit", "f_claim", "f_claim_ok"), 0)
           for k in ("hand", "foot")}
    for c in clips:
        s = score_clip(c)
        for k in tot:
            for m in tot[k]:
                tot[k][m] += s[k][m]
    res = {}
    for k, t in tot.items():
        p = t["pairs_hit"] / max(1, t["pairs_pred"])
        r = t["pairs_hit"] / max(1, t["pairs_true"])
        res[k] = dict(pair_precision=round(p, 3), pair_recall=round(r, 3), pair_f1=round(2 * p * r / max(1e-9, p + r), 3),
                      frame_recall=round(t["f_hit"] / max(1, t["f_true"]), 3),
                      frame_precision=round(t["f_claim_ok"] / max(1, t["f_claim"]), 3))
    res["clips"] = len(clips)
    return res


if __name__ == "__main__":
    print(json.dumps(main(sys.argv[1]), indent=1))
