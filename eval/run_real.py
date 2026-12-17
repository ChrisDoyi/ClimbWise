import sys, cv2, json
import os; sys.path.insert(0, os.path.dirname(os.path.dirname(os.path.abspath(__file__))))
from analyze import analyze, to_json
img_path, x, y, out = sys.argv[1], int(sys.argv[2]), int(sys.argv[3]), sys.argv[4]
angle = float(sys.argv[5]) if len(sys.argv) > 5 else 5
r = analyze(cv2.imread(img_path), (x, y), wall_angle=angle, route_height_m=4.0)
cv2.imwrite(out, r["image"]); j = to_json(r)
print(len(j["holds"]), "holds", j["grade"]["grade"], [ (h["id"], h["kind"]) for h in j["holds"]][:12], j["warning"])
