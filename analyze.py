"""Core image analysis for the climb analyzer prototype.

Pipeline:
  1. Detect hold masks and select the tapped color, with a color-only fallback.
  2. Describe each hold (size, shape, orientation) and guess its type.
  3. Estimate the best pull direction for each hold (2D heuristic).
  4. Order holds bottom-to-top, build moves, give body-position hints.
  5. Estimate a V-grade range from move lengths, hold types and wall angle.

Hold typing, pull direction and move hints use image-based heuristics.
"""
from __future__ import annotations

import math
from dataclasses import dataclass, asdict, field

import cv2
import numpy as np

from detector import detect_masks, select_route


# ---------------------------------------------------------------- data types
@dataclass
class Hold:
    id: int
    x: float            # centroid, px
    y: float
    area: float         # px^2
    width_cm: float     # long axis, estimated
    elongation: float   # long / short axis
    angle_deg: float    # long-axis angle in image (0 = horizontal)
    kind: str           # guessed hold type
    pull: tuple[float, float] = (0.0, 1.0)   # unit vector, image coords (+y = down)
    pull_label: str = ""
    role: str = "hand"  # hand / foot / start / finish
    contour: list = field(default_factory=list, repr=False)


@dataclass
class Move:
    frm: int
    to: int
    distance_cm: float
    reach_ratio: float  # distance / climber wingspan
    hint: str


# ------------------------------------------------------------ segmentation
def sample_color(hsv: np.ndarray, x: int, y: int, r: int = 6) -> np.ndarray:
    h, w = hsv.shape[:2]
    patch = hsv[max(0, y - r):min(h, y + r + 1), max(0, x - r):min(w, x + r + 1)]
    return np.median(patch.reshape(-1, 3), axis=0)


def color_matches(L, A, B, L0: float, A0: float, B0: float, tol: float = 1.0):
    """Which colors (Lab, with a*/b* centred on 0) belong to the same route as (L0, A0, B0).

    Two tests, either is enough:
    - close in a*b* (the original rule), and
    - same hue angle and at least as colorful, even if much MORE colorful. The same plastic
      looks washed out under bright light or chalk and vivid in shade or against a coloured
      wall section. On a real slab photo the rule-1-only version missed 4 big orange holds on
      the blue panel because they were twice as saturated as the tapped one.
    """
    chroma0 = math.hypot(A0, B0)
    chroma = np.hypot(A, B)
    if chroma0 < 12:
        # Neutral hold (white / grey / black): low chroma, similar lightness.
        return (chroma < 12) & (np.abs(L - L0) < 30 * tol)
    close = (np.hypot(A - A0, B - B0) < max(10.0, 0.45 * chroma0) * tol) & (chroma > 0.45 * chroma0)
    hue0 = math.degrees(math.atan2(B0, A0))
    dhue = np.abs((np.degrees(np.arctan2(B, A)) - hue0 + 180) % 360 - 180)
    same_hue = ((dhue < 12 * tol) & (chroma >= max(15.0, 0.6 * chroma0))
                & (chroma <= 3.0 * chroma0))
    return (close | same_hue) & (L > 15)  # ignore near-black shadows


def segment_route(img_bgr: np.ndarray, tap: tuple[int, int], tol: float = 1.0) -> np.ndarray:
    """Binary mask of pixels that match the tapped hold's color.

    Works in Lab color space and compares only the a*b* (color) channels, because
    gym lighting and shadows mostly change L (lightness). Tested on real gym photos:
    HSV hue+value matching only caught the shadowed half of lit holds.
    """
    blur = cv2.GaussianBlur(img_bgr, (5, 5), 0)
    lab = cv2.cvtColor(blur, cv2.COLOR_BGR2LAB).astype(np.float32)
    L, A, B = lab[..., 0], lab[..., 1] - 128, lab[..., 2] - 128
    L0, A0, B0 = sample_color(lab, *tap)
    mask = color_matches(L, A, B, L0, A0 - 128, B0 - 128, tol)

    mask = mask.astype(np.uint8) * 255
    k = cv2.getStructuringElement(cv2.MORPH_ELLIPSE, (5, 5))
    mask = cv2.morphologyEx(mask, cv2.MORPH_OPEN, k, iterations=1)
    mask = cv2.morphologyEx(mask, cv2.MORPH_CLOSE, k, iterations=2)
    return mask


def find_holds(mask: np.ndarray, min_area_frac: float = 0.00015,
               max_area_frac: float = 0.03) -> list[np.ndarray]:
    """Blobs that look like holds. Very large or very ragged blobs are usually
    painted wall sections of the same color, so they are dropped."""
    h, w = mask.shape
    contours, _ = cv2.findContours(mask, cv2.RETR_EXTERNAL, cv2.CHAIN_APPROX_SIMPLE)
    keep = []
    for c in contours:
        area = cv2.contourArea(c)
        if not (min_area_frac * h * w <= area <= max_area_frac * h * w):
            continue
        hull = cv2.contourArea(cv2.convexHull(c)) or area
        if area / hull < 0.4:
            continue
        keep.append(c)
    return keep


# ------------------------------------------------------------ description
def describe(contour: np.ndarray, px_per_cm: float, idx: int) -> Hold:
    m = cv2.moments(contour)
    cx, cy = m["m10"] / m["m00"], m["m01"] / m["m00"]
    pts = contour.reshape(-1, 2).astype(np.float64)
    if len(pts) >= 5:
        cov = np.cov((pts - pts.mean(0)).T)
        evals, evecs = np.linalg.eigh(cov)
        long_vec = evecs[:, 1]
        elong = math.sqrt(max(evals[1], 1e-6) / max(evals[0], 1e-6))
    else:
        long_vec, elong = np.array([1.0, 0.0]), 1.0
    angle = math.degrees(math.atan2(long_vec[1], long_vec[0])) % 180
    _, _, bw, bh = cv2.boundingRect(contour)
    width_cm = max(bw, bh) / px_per_cm
    area = cv2.contourArea(contour)
    hull_area = cv2.contourArea(cv2.convexHull(contour)) or area
    solidity = area / hull_area

    if elong > 2.2 and width_cm < 25:
        kind = "crimp / edge"
    elif elong > 2.2:
        kind = "rail / undercling edge"
    elif width_cm >= 28 and solidity > 0.85:
        kind = "sloper / volume"
    elif width_cm >= 15:
        kind = "jug"
    elif solidity < 0.8:
        kind = "pocket / pinch"
    else:
        kind = "small hold (pinch or crimp)"

    return Hold(id=idx, x=cx, y=cy, area=area, width_cm=round(width_cm, 1),
                elongation=round(elong, 2), angle_deg=round(angle, 1), kind=kind,
                contour=contour.reshape(-1, 2).tolist())


# ------------------------------------------------------------ wall style
def wall_style(wall_angle: float) -> str:
    """slab (< -3 deg), vertical (-3..15), overhang (15..50), roof (> 50). Positive = overhanging."""
    if wall_angle < -3:
        return "slab"
    if wall_angle <= 15:
        return "vertical"
    if wall_angle <= 50:
        return "overhang"
    return "roof"


# ------------------------------------------------------------ force direction
def pull_direction(hold: Hold, route_cx: float, wall_angle: float) -> None:
    """Best guess at the direction to pull (image coords, +y down).

    Idea: you load a hold perpendicular to its usable edge. In a 2D photo the
    usable edge of an elongated hold is most likely along its long axis, so we
    pull perpendicular to it, choosing the side that points down and toward the
    climber's body (the route's center line). Round holds get a straight-down pull.
    """
    a = math.radians(hold.angle_deg)
    if hold.elongation > 1.6:
        nx, ny = -math.sin(a), math.cos(a)          # normal to the long axis
        if ny < 0:
            nx, ny = -nx, -ny                       # point downward
        if abs(nx) > 0.6:                           # mostly sideways -> sidepull/gaston
            toward_body = 1.0 if route_cx > hold.x else -1.0
            if nx * toward_body < 0:
                nx, ny = -nx, -ny
            label = "sidepull: pull toward your body, hip close on this side"
        else:
            label = "pull down across the edge" if hold.kind.startswith("crimp") else "pull down"
    else:
        nx, ny = 0.0, 1.0
        label = "pull straight down"
        if hold.kind.startswith("sloper"):
            label = "sloper: pull down, keep hips low and arm straight"

    style = wall_style(wall_angle)
    if style == "slab":
        # On slab the feet carry almost all the weight. Hands balance and press;
        # big pulls peel you off the wall.
        if hold.kind.startswith(("sloper", "jug")):
            label = "slab: press down on it (palm or mantle) once it's below your chest"
        label += "; slab: light hands, weight on your feet, hips out over your toes"
    elif style == "overhang":
        label += "; overhang: pull in toward the wall and keep toe tension"
    elif style == "roof":
        label += "; roof: pull toward your body and keep a toe or heel hooked"
    n = math.hypot(nx, ny) or 1.0
    hold.pull = (round(nx / n, 3), round(ny / n, 3))
    hold.pull_label = label


# ------------------------------------------------------------ sequence
def order_hand_holds(holds: list[Hold]) -> list[Hold]:
    """Hand holds in climbing order.

    Holds marked "start" always come first and holds marked "finish" always come
    last, even if the user marked them above or below other holds. With two start
    holds (one per hand) or two finish holds, each group is ordered bottom to top.
    Remaining hand holds go bottom to top in between. Feet are left out.
    """
    by_height = lambda h: -h.y  # noqa: E731  (larger y = lower in the image)
    starts = sorted((h for h in holds if h.role == "start"), key=by_height)
    finishes = sorted((h for h in holds if h.role == "finish"), key=by_height)
    middle = sorted((h for h in holds if h.role == "hand"), key=by_height)
    return starts + middle + finishes


def build_moves(holds: list[Hold], px_per_cm: float, wingspan_cm: float,
                wall_angle: float) -> list[Move]:
    hands = order_hand_holds(holds)
    moves = []
    for a, b in zip(hands, hands[1:]):
        dx, dy = (b.x - a.x) / px_per_cm, (a.y - b.y) / px_per_cm
        dist = math.hypot(dx, dy)
        ratio = dist / wingspan_cm
        hints = []
        style = wall_style(wall_angle)
        sideways = abs(dx) > abs(dy) * 1.2
        side = "right" if dx > 0 else "left"
        if style == "slab":
            # Slab: progress comes from the feet. Long moves are high-steps and rock-overs,
            # sideways moves are weight shifts; dynos are rare and risky.
            if ratio > 0.55:
                hints.append("long for slab: high-step, rock your hips over that foot and stand up slowly "
                             "(or a controlled run-and-jump if it's a coordination slab)")
            elif ratio > 0.4:
                hints.append("big reach: get your feet higher first, then stand tall on straight legs")
            if sideways:
                hints.append(f"moving {side}: shift your full weight onto the {side} foot before you reach")
            hints.append("eyes on your feet, smear with heels low, keep hips away from the wall")
        else:
            if ratio > 0.55:
                hints.append("long move, likely dynamic: load your legs and generate from the hips")
            elif ratio > 0.4:
                hints.append("big reach: straight arms, push with legs before reaching")
            if sideways:
                hints.append(f"traversing {side}: flag the opposite leg or turn the {side} hip into the wall")
            elif dy > 0 and abs(dx) < dy * 0.5 and ratio > 0.3:
                hints.append("straight-up move: try a drop knee or high step to get hips close")
            if style in ("overhang", "roof") and wall_angle > 25:
                hints.append("steep: keep a toe hooked or heel on so feet don't cut")
            if not hints:
                hints.append("static move: hips over feet, reach with a straight arm")
        moves.append(Move(a.id, b.id, round(dist, 1), round(ratio, 2), "; ".join(hints)))
    return moves


# ------------------------------------------------------------ grading
KIND_DIFFICULTY = {
    "jug": 0.0, "rail / undercling edge": 0.8, "sloper / volume": 1.6,
    "small hold (pinch or crimp)": 1.6, "pocket / pinch": 2.0, "crimp / edge": 2.2,
}


def estimate_grade(holds: list[Hold], moves: list[Move], wall_angle: float) -> dict:
    """Linear grade model.

    Weights were fit on 13,526 real MoonBoard 2016 problems (40 degree wall,
    benchmarks or 5+ repeats), 5-fold CV: 41% exact, 86% within one grade,
    MAE 0.76 (always-guess-median baseline: 27% / 82% / 1.07).
    The wall-angle adjustment is NOT fit (MoonBoard is always 40 degrees);
    it is a guess of about 1 grade per 12 degrees.
    """
    if not moves:
        return {"grade": "?", "low": None, "high": None, "score": None,
                "why": "Need at least two holds to estimate a grade."}
    reach = [m.reach_ratio for m in moves]
    avg_reach, max_reach = sum(reach) / len(reach), max(reach)
    hold_diff = sum(KIND_DIFFICULTY.get(h.kind, 1.0) for h in holds) / len(holds)
    n = len(holds)

    at_40 = 1.494 + 3.469 * hold_diff + 3.4 * avg_reach + 1.257 * max_reach - 0.189 * n
    # Not fit: MoonBoard is always 40 deg. ~1 grade per 12 deg, and slabs are treated like
    # vertical walls, because slab difficulty comes from small feet and balance, which this
    # model can't see yet, not from the angle itself.
    angle_adj = (max(wall_angle, 0.0) - 40) / 12.0
    score = at_40 + angle_adj
    v = int(round(min(max(score, 0), 14)))
    why = (f"hold difficulty {hold_diff:.1f}/2.2, wall {wall_angle:.0f}\u00b0, "
           f"average reach {avg_reach:.0%} of wingspan, longest {max_reach:.0%}, {n} holds. "
           f"Tends to under-grade hard climbs (V8+) and slightly over-grade easy ones.")
    return {"grade": f"V{v}", "low": max(0, v - 1), "high": v + 1,
            "score": round(score, 2), "why": why}


# ------------------------------------------------------------ drawing
def annotate(img: np.ndarray, holds: list[Hold], moves: list[Move]) -> np.ndarray:
    out = img.copy()
    scale = max(img.shape[:2]) / 1000
    by_id = {h.id: h for h in holds}
    for m in moves:
        a, b = by_id[m.frm], by_id[m.to]
        cv2.line(out, (int(a.x), int(a.y)), (int(b.x), int(b.y)), (255, 255, 255),
                 max(1, int(2 * scale)), cv2.LINE_AA)
    for h in holds:
        cnt = np.array(h.contour, dtype=np.int32).reshape(-1, 1, 2)
        color = {"start": (0, 200, 0), "finish": (0, 0, 230), "foot": (200, 200, 0)}.get(h.role, (0, 220, 255))
        cv2.drawContours(out, [cnt], -1, color, max(2, int(3 * scale)))
        L = 60 * scale + math.sqrt(h.area) * 0.6
        tip = (int(h.x + h.pull[0] * L), int(h.y + h.pull[1] * L))
        cv2.arrowedLine(out, (int(h.x), int(h.y)), tip, (255, 0, 255),
                        max(2, int(4 * scale)), cv2.LINE_AA, tipLength=0.3)
        cv2.putText(out, str(h.id), (int(h.x) + 8, int(h.y) - 8), cv2.FONT_HERSHEY_SIMPLEX,
                    0.8 * scale, (0, 0, 0), max(3, int(5 * scale)), cv2.LINE_AA)
        cv2.putText(out, str(h.id), (int(h.x) + 8, int(h.y) - 8), cv2.FONT_HERSHEY_SIMPLEX,
                    0.8 * scale, (255, 255, 255), max(1, int(2 * scale)), cv2.LINE_AA)
    return out


# ------------------------------------------------------------ entry point
def working_image(img_bgr: np.ndarray) -> np.ndarray:
    height, width = img_bgr.shape[:2]
    scale = min(1.0, 1400 / max(height, width))
    if scale == 1.0:
        return img_bgr
    return cv2.resize(img_bgr, (max(1, round(width * scale)), max(1, round(height * scale))),
                      interpolation=cv2.INTER_AREA)


def analyze(img_bgr: np.ndarray, tap: tuple[int, int], wall_angle: float = 0.0,
            climber_height_cm: float = 175.0, ape_index_cm: float = 0.0,
            route_height_m: float = 0.0, tolerance: float = 1.0,
            foot_rows_frac: float = 0.0) -> dict:
    # Downscale big phone photos for speed; report coords in the working image.
    original_h, original_w = img_bgr.shape[:2]
    img_bgr = working_image(img_bgr)
    height, width = img_bgr.shape[:2]
    tap = (min(width - 1, max(0, tap[0] * width // original_w)),
           min(height - 1, max(0, tap[1] * height // original_h)))

    detected = detect_masks(img_bgr)
    if detected is None:
        contours = find_holds(segment_route(img_bgr, tap, tolerance))
    else:
        contours = select_route(img_bgr, detected, tap, tolerance)
    # Route IDs keep their legacy numbering. Other detected instances follow them.
    selected = {id(contour) for contour in contours}
    candidates = sorted(contours, key=_centroid_y, reverse=True)
    candidates.extend(c for c in (detected or []) if id(c) not in selected)
    edits = [
        {"id": idx, "polygon": contour.reshape(-1, 2).tolist(),
         "role": "hand", "included": id(contour) in selected}
        for idx, contour in enumerate(candidates, 1)
    ]
    return _analyze_edits(
        img_bgr, edits, wall_angle, climber_height_cm + ape_index_cm, route_height_m,
        auto_foot_frac=foot_rows_frac,
    )


def _centroid_y(contour: np.ndarray) -> float:
    moments = cv2.moments(contour)
    return moments["m01"] / moments["m00"]


def reanalyze(img_bgr: np.ndarray, edits: list[dict], wall_angle: float = 0.0,
              climber_height_cm: float = 175.0, ape_index_cm: float = 0.0,
              route_height_m: float = 0.0) -> dict:
    """Analyze submitted polygons in the coordinate space returned by analyze."""
    return _analyze_edits(working_image(img_bgr), edits, wall_angle,
                          climber_height_cm + ape_index_cm, route_height_m)


def choose_scale(img: np.ndarray, contours: list, span_px: float,
                 route_height_m: float | None) -> tuple[float, dict]:
    """Pixels per cm, and where that number came from.

    1. If the user typed a route height (> 0), trust it.
    2. Otherwise use the bolt-hole grid (scale.py), but only if the route's holds then
       come out a plausible size (median long side 5-40 cm).
    3. Otherwise assume the route spans 4 m.
    """
    if route_height_m and route_height_m > 0:
        return span_px / (route_height_m * 100), {
            "source": "route height you entered", "route_height_m": round(route_height_m, 2)}
    from scale import estimate_px_per_cm
    grid = estimate_px_per_cm(img)
    if grid:
        sizes = sorted(max(cv2.boundingRect(c)[2:]) / grid["px_per_cm"] for c in contours)
        median_hold_cm = sizes[len(sizes) // 2]
        if 5 <= median_hold_cm <= 40:
            return grid["px_per_cm"], {
                "source": "bolt-hole grid", "route_height_m": round(span_px / grid["px_per_cm"] / 100, 2),
                "median_hold_cm": round(median_hold_cm, 1), **grid}
    return span_px / 400.0, {"source": "default 4 m route (no clear bolt-hole grid)",
                             "route_height_m": 4.0}


def _analyze_edits(img: np.ndarray, edits: list[dict], wall_angle: float, wingspan: float,
                   route_height_m: float, auto_foot_frac: float | None = None) -> dict:
    height, width = img.shape[:2]
    contours = []
    for edit in edits:
        pts = np.asarray(edit["polygon"], dtype=np.int32)
        contour = pts.reshape(-1, 1, 2)
        x, y, w, h = cv2.boundingRect(contour)
        if x < 0 or y < 0 or x + w > width or y + h > height or cv2.contourArea(contour) == 0:
            raise ValueError(f"Hold {edit['id']} must have a nonzero polygon inside the image")
        if edit["included"]:
            contours.append((edit, contour, y, h))

    holds = []
    moves = []
    px_per_cm = None
    scale = None
    warning = None
    if contours:
        span_px = max(y + h for _, _, y, h in contours) - min(y for _, _, y, _ in contours)
        px_per_cm, scale = choose_scale(img, [c for _, c, _, _ in contours], span_px, route_height_m)
        for edit, contour, _, _ in contours:
            hold = describe(contour, px_per_cm, edit["id"])
            hold.role = edit["role"]
            holds.append(hold)
        holds.sort(key=lambda h: -h.y)
        if auto_foot_frac is not None:
            if auto_foot_frac > 0:
                cutoff = holds[0].y - auto_foot_frac * span_px
                for hold in holds:
                    if hold.y > cutoff:
                        hold.role = "foot"
            hands = [hold for hold in holds if hold.role != "foot"] or holds
            hands[0].role = "start"
            hands[-1].role = "finish"
        route_cx = float(np.median([h.x for h in holds]))
        for hold in holds:
            pull_direction(hold, route_cx, wall_angle)
        moves = build_moves(holds, px_per_cm, wingspan, wall_angle)
    elif auto_foot_frac is not None:
        warning = "No holds of that color found. Tap the center of a hold."
    else:
        warning = "No holds selected."

    roles = {hold.id: hold.role for hold in holds}
    candidates = [dict(edit, role=roles.get(edit["id"], edit["role"])) for edit in edits]
    grade = estimate_grade(holds, moves, wall_angle)
    return {"holds": holds, "moves": moves, "grade": grade,
            "image": annotate(img, holds, moves), "px_per_cm": px_per_cm,
            "scale": scale, "candidates": candidates, "warning": warning}


def to_json(result: dict) -> dict:
    holds = []
    for h in result["holds"]:
        d = asdict(h)
        d["polygon"] = d.pop("contour")
        d["x"], d["y"] = round(d["x"], 1), round(d["y"], 1)
        holds.append(d)
    return {"holds": holds, "moves": [asdict(m) for m in result["moves"]],
            "grade": result["grade"], "warning": result.get("warning"),
            "candidates": result.get("candidates", []), "scale": result.get("scale")}
