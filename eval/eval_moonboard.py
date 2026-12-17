"""Test the analyzer's move + grade logic on real graded MoonBoard 2016 problems."""
import sys, csv, json, random, collections
import os; HERE = os.path.dirname(os.path.abspath(__file__)); sys.path[:0] = [HERE, os.path.dirname(HERE)]
import numpy as np
from safe_pickle import load
from analyze import Hold, build_moves, estimate_grade

RAW = sys.argv[1]
FONT_TO_V = {"6B": 4, "6B+": 4, "6C": 5, "6C+": 5, "7A": 6, "7A+": 7, "7B": 8, "7B+": 8,
             "7C": 9, "7C+": 10, "8A": 11, "8A+": 12, "8B": 13, "8B+": 14}
SPACING_CM = 20.0   # MoonBoard hold grid is ~20 cm (wall is 40° overhang)

diff = {}
for side in ("Left", "Right"):
    with open(f"{RAW}/HoldFeature2016{side}Hand.csv", encoding="utf-8-sig") as f:
        for r in csv.DictReader(f):
            diff.setdefault((int(r["X_coord"]), int(r["Y_coord"])), []).append(int(r["Difficulties"]))
diff = {k: sum(v) / len(v) for k, v in diff.items()}

def kind_for(d):
    # MoonBoard hold rating: higher = easier hold (confirmed: it correlates negatively with grade)
    if d >= 7.5: return "jug"
    if d >= 5.5: return "rail / undercling edge"
    if d >= 3.5: return "small hold (pinch or crimp)"
    if d >= 2: return "pocket / pinch"
    return "crimp / edge"

data = load(f"{RAW}/moonGen_scrape_2016_final")
rows = []
for p in data.values():
    if p["grade"] not in FONT_TO_V: continue
    if not (p["is_benchmark"] or (p.get("repeats") or 0) >= 5): continue   # trustworthy grades only
    pts = p["start"] + p["mid"] + p["end"]
    holds = []
    for i, (x, y) in enumerate(sorted(pts, key=lambda q: q[1]), 1):
        h = Hold(id=i, x=x * SPACING_CM, y=-y * SPACING_CM, area=1, width_cm=10, elongation=1,
                 angle_deg=0, kind=kind_for(diff.get((x, y), 5)))
        holds.append(h)
    moves = build_moves(holds, 1.0, 175.0, 40.0)
    g = estimate_grade(holds, moves, 40.0)
    reach = [m.reach_ratio for m in moves] or [0]
    rows.append(dict(true=FONT_TO_V[p["grade"]], pred=int(g["grade"][1:]) if g["grade"] != "?" else None,
                     n=len(holds), avg_reach=float(np.mean(reach)), max_reach=float(max(reach)),
                     hold_diff=float(np.mean([diff.get((x, y), 5) for x, y in pts])),
                     max_hold=float(max(diff.get((x, y), 5) for x, y in pts)),
                     bench=p["is_benchmark"]))
rows = [r for r in rows if r["pred"] is not None]
json.dump(rows, open(os.path.join(HERE, "moonboard_rows.json"), "w"))

def report(name, y, yhat):
    y, yhat = np.array(y), np.array(yhat)
    err = yhat - y
    print(f"{name:32s} n={len(y):5d} exact={np.mean(err==0):5.1%} within1={np.mean(abs(err)<=1):5.1%} "
          f"MAE={np.mean(abs(err)):.2f} bias={np.mean(err):+.2f}")

y = [r["true"] for r in rows]
print("grade counts:", sorted(collections.Counter(y).items()))
report("current heuristic", y, [r["pred"] for r in rows])
med = int(np.median(y)); report("baseline: always median", y, [med] * len(y))

# Calibrate: linear fit on the same features, 5-fold CV
feats = ["n", "avg_reach", "max_reach", "hold_diff", "max_hold"]
X = np.array([[r[f] for f in feats] + [1.0] for r in rows]); Y = np.array(y, float)
idx = list(range(len(rows))); random.Random(0).shuffle(idx); folds = [idx[i::5] for i in range(5)]
pred = np.zeros(len(Y))
for k in range(5):
    test = set(folds[k]); tr = [i for i in idx if i not in test]; te = folds[k]
    w, *_ = np.linalg.lstsq(X[tr], Y[tr], rcond=None)
    pred[te] = X[te] @ w
pred = np.clip(np.round(pred), 4, 14)
report("calibrated linear (5-fold CV)", y, pred)
w, *_ = np.linalg.lstsq(X, Y, rcond=None)
print("weights:", dict(zip(feats + ["bias"], np.round(w, 3))))
for f in feats:
    print(f"corr(grade, {f}) = {np.corrcoef(X[:, feats.index(f)], Y)[0,1]:+.2f}")
