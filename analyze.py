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
    pull_override: str | None = None  # user's pull direction (a PULL_DIRECTIONS key), wins over the guess
    contour: list = field(default_factory=list, repr=False)


@dataclass
class Move:
    frm: int
    to: int
    distance_cm: float
    reach_ratio: float  # distance / climber wingspan
    hint: str
    hand: str = ""          # "left" / "right": which hand moves (image left = climber's left)
    technique: str = ""     # short name: static, flag, drop knee, cross-through, match, deadpoint ...
    balance: str = ""       # which foot to stand on / what keeps you from barn-dooring
    push_foot: int | None = None  # foothold to drive from on big moves (foot -> hip -> target line)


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
PULL_DIRECTIONS = {
    "down": (0, 1), "up": (0, -1), "left": (-1, 0), "right": (1, 0),
    "down-left": (-1, 1), "down-right": (1, 1), "up-left": (-1, -1), "up-right": (1, -1),
}


def pull_direction(hold: Hold, route_cx: float, wall_angle: float) -> None:
    """Best guess at the direction to pull (image coords, +y down).

    Idea: you load a hold perpendicular to its usable edge. In a 2D photo the
    usable edge of an elongated hold is most likely along its long axis, so we
    pull perpendicular to it, choosing the side that points down and toward the
    climber's body (the route's center line). Round holds get a straight-down pull.
    """
    if hold.pull_override:
        nx, ny = PULL_DIRECTIONS[hold.pull_override]
        hold.pull = (round(nx / math.hypot(nx, ny), 3), round(ny / math.hypot(nx, ny), 3))
        hold.pull_label = f"pull {hold.pull_override} (your setting)"
        return
    a = math.radians(hold.angle_deg)
    if hold.elongation > 1.25:
        nx, ny = -math.sin(a), math.cos(a)          # normal to the long axis
        if ny < 0:
            nx, ny = -nx, -ny                       # point downward
        if hold.elongation < 1.6:
            # Only a bit longer than wide (e.g. a diagonal sloper): lean the arrow from
            # straight down toward the normal instead of trusting the shape fully.
            w = (hold.elongation - 1.25) / 0.35
            nx, ny = w * nx, (1 - w) + w * ny
        if abs(nx) > 0.8 * math.hypot(nx, ny):      # near-vertical edge -> sidepull/gaston
            # Pull sideways toward your body. Only the sideways part flips: flipping the
            # whole vector made diagonal holds point UP (Chris, 2026-12-18).
            toward_body = 1.0 if route_cx > hold.x else -1.0
            nx, ny = toward_body * abs(nx), abs(ny)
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


# ------------------------------------------------------------ hands vs feet
FOOT_MAX_CM = 9.0        # screw-ons, chips and small edges: typical footholds
LOW_ZONE_CM = 90.0       # holds this close to the lowest route hold are below any start


def foot_score(hold: Hold, lowest_y: float, px_per_cm: float, median_area: float = 0.0) -> int:
    """How foot-like a hold is: 0 (hand) .. 4 (clearly a foot)."""
    score = 0
    if median_area and hold.area < 0.15 * median_area:
        score += 2                                    # tiny next to the route's other holds
                                                      # (works even when the cm scale is off)
    if hold.width_cm < FOOT_MAX_CM * 0.7:
        score += 2                                    # tiny chip / screw-on
    elif hold.width_cm < FOOT_MAX_CM:
        score += 1
    if (lowest_y - hold.y) / px_per_cm < LOW_ZONE_CM:
        score += 1                                    # low on the wall
    # Shape (Chris): crimps are small too, but they have a long usable edge; feet are
    # round, bulby specks with no real width.
    if hold.elongation >= 1.8:
        score -= 2                                    # an edge: likely a crimp
    elif hold.elongation < 1.4 and score >= 2:
        score += 1                                    # a round speck: likely a foot
    return score


def infer_footholds(holds: list[Hold], px_per_cm: float) -> None:
    """Mark likely footholds (role="foot") on a fresh analysis.

    Footholds on set routes are the small holds (chips, screw-ons, small edges) and
    anything below the start. Rules: score >= 2 is a foot. The top hold is never a foot,
    and at least two hand holds always remain. User edits skip this (roles they set win).
    """
    if len(holds) < 3:
        return
    lowest_y = max(h.y for h in holds)
    top = min(holds, key=lambda h: h.y)
    median_area = float(np.median([h.area for h in holds]))
    scored = sorted(((foot_score(h, lowest_y, px_per_cm, median_area), h) for h in holds if h is not top
                     and h.role == "hand"), key=lambda t: -t[0])
    hands_left = sum(1 for h in holds if h.role != "foot")
    for score, hold in scored:
        if score >= 2 and hands_left > 2:
            hold.role = "foot"
            hands_left -= 1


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


def _side(dx: float) -> str:
    return "left" if dx < 0 else "right"


def _other(side: str) -> str:
    return "right" if side == "left" else "left"


def _start_hands(hands: list[Hold]) -> tuple[Hold, Hold, int]:
    """(left-hand hold, right-hand hold, index of first hold still to climb)."""
    starts = [h for h in hands if h.role == "start"]
    if len(starts) >= 2:
        a, b = sorted(starts[:2], key=lambda h: h.x)
        return a, b, 2
    return hands[0], hands[0], 1  # matched on a single start hold


def _choose_hand(left: Hold, right: Hold, target: Hold, px_per_cm: float, wingspan_cm: float) -> str:
    """Which hand goes to the target.

    Pick the hand that leaves your two hands closest together after the move (the
    staying hand's hold is nearest the target), with a penalty for crossing over the
    other hand. This naturally brings up a lagging low hand instead of leaving it
    behind, and only crosses through when it's clearly shorter.
    """
    if left is right:
        return _side(target.x - left.x) if abs(target.x - left.x) > 1e-6 else "right"

    def cost(hand: str) -> float:
        stay = right if hand == "left" else left
        span = math.hypot(target.x - stay.x, target.y - stay.y) / px_per_cm
        crossing = (target.x > stay.x) if hand == "left" else (target.x < stay.x)
        return span + (1.0 * wingspan_cm if crossing else 0.0)

    return min(("left", "right"), key=cost)


def _footholds_near(feet: list[Hold], stay: Hold, target: Hold, side: str,
                    px_per_cm: float, wingspan_cm: float) -> list[Hold]:
    """Footholds on `side` of the body that you could stand on for this move: below
    both hands and within about one wingspan below the staying hand."""
    body_x = (stay.x + target.x) / 2
    low_hand_y = max(stay.y, target.y)
    out = []
    for f in feet:
        below_cm = (f.y - low_hand_y) / px_per_cm
        on_side = f.x < body_x if side == "left" else f.x > body_x
        if 0 < below_cm < 1.1 * wingspan_cm and on_side:
            out.append(f)
    return sorted(out, key=lambda f: abs(f.y - low_hand_y - 0.6 * wingspan_cm * px_per_cm))


HIP_WIDTH_CM = 30.0


def _push_foot(feet: list[Hold], stay: Hold, target: Hold, px_per_cm: float,
               wingspan_cm: float) -> tuple[Hold | None, float]:
    """Foothold to push from on a big move, and its alignment angle in degrees.

    Board-climbing coaching: on a big or dynamic move the line foot -> hips -> target should
    be nearly straight, or the push flings you sideways off the wall. Hips are estimated as
    the midpoint of the foot and the staying hand. Among footholds you can reach (below the
    hands, within ~1.1 wingspan of the staying hand) whose line is within 30 degrees of the
    best, take the LOWEST: a higher foot costs more effort and grip for the same push.
    """
    cands = []
    low_hand_y = max(stay.y, target.y)
    for f in feet:
        below_cm = (f.y - low_hand_y) / px_per_cm
        if not (0 < below_cm and math.hypot(f.x - stay.x, f.y - stay.y) / px_per_cm < 1.1 * wingspan_cm):
            continue
        hip = ((f.x + stay.x) / 2, (f.y + stay.y) / 2)
        a = math.atan2(hip[1] - f.y, hip[0] - f.x)
        b = math.atan2(target.y - hip[1], target.x - hip[0])
        ang = abs(math.degrees((b - a + math.pi) % (2 * math.pi) - math.pi))
        cands.append((ang, f))
    if not cands:
        return None, 180.0
    best = min(a for a, _ in cands)
    ok = [(a, f) for a, f in cands if a <= best + 30]
    ang, foot = max(ok, key=lambda af: af[1].y)   # lowest in the image = largest y
    return foot, ang


def _foot_cues(feet: list[Hold], stay: Hold, target: Hold, dx: float, span: float, style: str,
               px_per_cm: float, wingspan_cm: float) -> tuple[int | None, list[str]]:
    """Push-foot / off-foot / heel-vs-toe cues shared by every move type."""
    hints: list[str] = []
    push = None
    if span > 0.55 and feet:
        foot, ang = _push_foot(feet, stay, target, px_per_cm, wingspan_cm)
        if foot is not None:
            push = foot.id
            hints.append(f"push from foothold {foot.id} so foot, hips and the target are in one line"
                         + ("" if ang < 35 else " (it's off-line: keep the push gentle)"))
            need = HIP_WIDTH_CM + 0.3 * abs(dx)
            off = [f for f in feet if f.id != foot.id and abs(f.x - foot.x) / px_per_cm >= need
                   and f.y > min(stay.y, target.y)]
            if off:
                hints.append(f"put your other foot on foothold {off[0].id}, at least hip-width apart")
            else:
                hints.append("no second foothold hip-width away: smear the other foot wide on the wall")
    if style in ("overhang", "roof") and feet:
        x0, x1 = sorted((stay.x, target.x))
        top = min(stay.y, target.y) - 20 * px_per_cm
        bot = max(stay.y, target.y) + 40 * px_per_cm
        for f in feet:
            if top <= f.y <= bot:
                if f.x < x0 or f.x > x1:
                    hints.append(f"foothold {f.id} is outside your hands: try a heel hook on it")
                else:
                    hints.append(f"foothold {f.id} is between your hands: toe hook it to keep your feet on")
                break
    if span > 0.85:
        hints.append("near your full span: turn your shoulders so they point at the hold")
    below = [f for f in feet if f.y > stay.y]
    if stay.kind.startswith("sloper") and below:
        # Feet too high push you off slopers; flag or smear low and let gravity load the hand.
        leg_px = 0.47 * wingspan_cm * px_per_cm
        high = min(below, key=lambda f: f.y)
        if high.y - stay.y < 0.4 * leg_px:
            hints.append(f"foothold {high.id} sits high under a sloper and will push you off it: "
                         "flag or smear lower and let your weight hang on the hand")
    px_pull = stay.pull[0]
    if abs(px_pull) > 0.5 and below:
        # Opposition: the foot pushes against the hand's sideways pull.
        side = [f for f in below if (f.x - stay.x) * px_pull < 0]
        if side and push not in {f.id for f in side}:
            f = min(side, key=lambda f: abs(f.y - stay.y))
            hints.append(f"your {'right' if px_pull > 0 else 'left'}-pulling hold wants opposition: "
                         f"push your foot on foothold {f.id} against it")
    return push, hints


def _move_advice(move_hand: str, stay: Hold, target: Hold, dx: float, dy: float, span: float,
                 wingspan_cm: float, style: str, crossing: bool, matching: bool,
                 feet: list[Hold] | None = None, px_per_cm: float = 1.0) -> tuple[str, str, list[str]]:
    """(technique, balance, extra hints) for one hand move.

    Balance rule (from Chris, and standard coaching): during a reach you hold on with the
    staying hand plus at least one foot. Those two contacts should be on OPPOSITE sides of
    your body (a diagonal). If they're on the same side, e.g. right hand + right foot while
    reaching left, your body swings open to the left: a barn door. So when reaching toward
    a side, stand on the foot on that side and flag the other leg out the opposite way as a
    counterweight. If the only good foot is on the staying-hand side, back-flag or drop knee.
    """
    M, S = move_hand, _other(move_hand)
    lateral = abs(dx) > 0.25 * wingspan_cm and abs(dx) > 0.6 * abs(dy)
    hints: list[str] = []
    if matching:
        return "match", f"keep weight centred over both feet while you match the {S} hand's hold", hints
    if crossing:
        technique = "cross-through"
        balance = (f"your {M} hand crosses over the {S} hand: turn your hips so the {S} hip faces the "
                   f"wall and keep both feet on; if you can't, bump the {S} hand first or match")
        return technique, balance, hints
    if style == "slab":
        side = _side(dx)
        if lateral:
            return ("weight shift", f"step your {side} foot over first and stand fully on it before the "
                    f"{M} hand moves; trail the {_other(side)} leg out for balance", hints)
        return ("high step" if span > 0.55 else "static",
                "stand up on your feet, hips out over your toes, hands for balance", hints)

    if lateral:
        reach_side = _side(dx)
        foot_note = ""
        if feet is not None:
            good = _footholds_near(feet, stay, target, reach_side, px_per_cm, wingspan_cm)
            bad = _footholds_near(feet, stay, target, _other(reach_side), px_per_cm, wingspan_cm)
            if good:
                foot_note = f" Use foothold {good[0].id} for your {reach_side} foot."
            elif bad:
                foot_note = (f" The only nearby foothold ({bad[0].id}) is on your {_other(reach_side)} side: "
                             f"barn-door risk, so back-flag or drop knee on it.")
        if style in ("overhang", "roof"):
            technique = "drop knee"
            balance = (f"hips first: turn your {S} hip into the wall, then reach. "
                       f"Drop your {S} knee (turn your {S} hip into the wall) to get the extra reach to the "
                       f"{reach_side}; that also stops the barn door") + foot_note
        else:
            technique = "flag"
            balance = (f"hips first: shift your hips {reach_side} over your {reach_side} foot, then reach. "
                       f"Stand on your {reach_side} foot and flag your {_other(reach_side)} leg out to the "
                       f"{_other(reach_side)} as a counterweight ({S} hand + {reach_side} foot is a stable "
                       f"diagonal). Don't hang off only your {S} hand and {S} foot: you'll barn-door open "
                       f"to the {reach_side}. If the only foot is on the {S} side, back-flag your "
                       f"{reach_side} leg behind it or drop your {S} knee.") + foot_note
        if span > 0.75:
            hints.append("it's far: commit with a small deadpoint at the end of the reach")
        return technique, balance, hints

    # Mostly vertical move.
    if span > 0.75:
        technique = "deadpoint / dyno"
        balance = "hips first: both feet on, sink your hips low, then drive through the legs and catch the hold at the top of the motion"
    elif span > 0.55:
        technique = "high step" if style != "roof" else "toe hook"
        balance = (f"hips first: start on straight arms with bent legs, bring a foot up only as high as you need "
                   f"(your {M} foot under the {M} hand works well), "
                   "pull with your arms first, then stand up on the foot (doing both at once pushes you off "
                   "the wall)" if style != "roof" else
                   "hook a toe or heel to keep your feet from cutting, then pull in")
    else:
        technique = "static"
        balance = f"hips first: hips close to the wall and under the move, then reach. Keep the {S} hand and the opposite ({M}) foot loaded, straight arm on the {S} hand"
    if style in ("overhang", "roof") and technique != "toe hook":
        hints.append("steep: keep toe tension (pull with your feet) so they don't cut")
    return technique, balance, hints


def build_moves(holds: list[Hold], px_per_cm: float, wingspan_cm: float,
                wall_angle: float) -> list[Move]:
    """Hand-by-hand sequence with a technique and balance cue for each move.

    Tracks which hand is on which hold (image left = climber's left, since the photo
    faces the wall), so cues can name the left/right hand, foot, flag and knee.
    """
    hands = order_hand_holds(holds)
    if len(hands) < 2:
        return []
    style = wall_style(wall_angle)
    left, right, i = _start_hands(hands)
    moves = []
    prev = hands[i - 1]
    for target in hands[i:]:
        hand = _choose_hand(left, right, target, px_per_cm, wingspan_cm)
        stay = right if hand == "left" else left
        mover_from = left if hand == "left" else right
        dx, dy = (target.x - stay.x) / px_per_cm, (stay.y - target.y) / px_per_cm
        # distance_cm / reach_ratio: hold-to-hold along the route order, the same feature
        # the grade model was fit on (MoonBoard), so grades don't depend on hand assignment.
        dist = math.hypot((target.x - prev.x) / px_per_cm, (prev.y - target.y) / px_per_cm)
        ratio = dist / wingspan_cm
        # span: how far apart your hands end up; this drives the technique choice.
        span = math.hypot(dx, dy) / wingspan_cm
        crossing = (hand == "left" and target.x > stay.x + 0.05 * wingspan_cm * px_per_cm) or \
                   (hand == "right" and target.x < stay.x - 0.05 * wingspan_cm * px_per_cm)
        matching = math.hypot(dx, dy) < 15
        technique, balance, extra = _move_advice(hand, stay, target, dx, dy, span, wingspan_cm,
                                                 style, crossing and not matching, matching,
                                                 feet=[h for h in holds if h.role == "foot"],
                                                 px_per_cm=px_per_cm)
        feet = [h for h in holds if h.role == "foot"]
        push, foot_hints = _foot_cues(feet, stay, target, dx, span, style, px_per_cm, wingspan_cm)
        if not moves:   # establishing is the first move
            foot_hints = ["before pulling on, set your ground foot under the start holds so you don't swing in"] + foot_hints
        extra = extra + foot_hints
        if not matching:
            balance = f"shift your weight onto your {_other(hand)} hand. " + balance[0].upper() + balance[1:]
        hint = f"{hand} hand, {technique}: {balance}"
        if extra:
            hint += "; " + "; ".join(extra)
        moves.append(Move(mover_from.id, target.id, round(dist, 1), round(ratio, 2), hint,
                          hand=hand, technique=technique, balance=balance, push_foot=push))
        if hand == "left":
            left = target
        else:
            right = target
        prev = target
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
    # MoonBoard problems (the fit data) list hand holds only, so grade from hand holds.
    holds = [h for h in holds if h.role != "foot"] or holds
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
        if m.push_foot in by_id:   # foot -> target push line on big moves
            f = by_id[m.push_foot]
            cv2.line(out, (int(f.x), int(f.y)), (int(b.x), int(b.y)), (0, 165, 255),
                     max(1, int(2 * scale)), cv2.LINE_AA)
    for h in holds:
        cnt = np.array(h.contour, dtype=np.int32).reshape(-1, 1, 2)
        color = {"start": (0, 200, 0), "finish": (0, 0, 230), "foot": (200, 200, 0)}.get(h.role, (0, 220, 255))
        cv2.drawContours(out, [cnt], -1, color, max(2, int(3 * scale)))
        if h.role != "foot":   # feet: outline and number only, no pull arrow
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
MAX_PHOTO_SIDE = 1600


def working_image(img_bgr: np.ndarray, max_side: int = 1400) -> np.ndarray:
    height, width = img_bgr.shape[:2]
    scale = min(1.0, max_side / max(height, width))
    if scale == 1.0:
        return img_bgr
    return cv2.resize(img_bgr, (max(1, round(width * scale)), max(1, round(height * scale))),
                      interpolation=cv2.INTER_AREA)


def analyze(img_bgr: np.ndarray, tap: tuple[int, int], wall_angle: float = 0.0,
            climber_height_cm: float = 175.0, ape_index_cm: float = 0.0,
            route_height_m: float = 0.0, tolerance: float = 1.0,
            foot_rows_frac: float = 0.0,
            marks: list[tuple[int, int, str]] | None = None, corridor: bool = True) -> dict:
    """`marks`: optional extra taps (x px, y px, "start" | "finish") in the original image.

    Tapped holds get that role and are always kept. With a finish tap, the route is also
    limited to holds near the line from the start hold(s) to the finish, so another
    same-color route elsewhere on the wall is left out.
    """
    # Downscale big phone photos for speed; report coords in the working image.
    original_h, original_w = img_bgr.shape[:2]
    img_bgr = working_image(img_bgr, MAX_PHOTO_SIDE)
    height, width = img_bgr.shape[:2]
    tap = (min(width - 1, max(0, tap[0] * width // original_w)),
           min(height - 1, max(0, tap[1] * height // original_h)))

    scaled = [(min(width - 1, max(0, x * width // original_w)),
               min(height - 1, max(0, y * height // original_h)), role) for x, y, role in marks or []]
    seeds = color_seeds(img_bgr, tap, scaled)
    detected = detect_masks(img_bgr)
    if detected is None:
        mask = np.zeros(img_bgr.shape[:2], np.uint8)
        for seed in seeds:
            mask |= segment_route(img_bgr, seed, tolerance)
        contours = find_holds(mask)
    else:
        contours = []
        for seed in seeds:   # union of each color tap's route
            contours += [c for c in select_route(img_bgr, detected, seed, tolerance)
                         if all(c is not k for k in contours)]
    roles: dict[int, str] = {}
    if scaled:
        contours, roles = apply_marks(contours, detected or [], scaled, corridor)
    # Route IDs keep their legacy numbering. Other detected instances follow them.
    selected = {id(contour) for contour in contours}
    candidates = sorted(contours, key=_centroid_y, reverse=True)
    candidates.extend(c for c in (detected or []) if id(c) not in selected)
    edits = [
        {"id": idx, "polygon": contour.reshape(-1, 2).tolist(),
         "role": roles.get(id(contour), "hand"), "included": id(contour) in selected,
         "pull_override": None}
        for idx, contour in enumerate(candidates, 1)
    ]
    result = _analyze_edits(
        img_bgr, edits, wall_angle, climber_height_cm + ape_index_cm, route_height_m,
        auto_foot_frac=foot_rows_frac,
    )
    result["detector"] = "color" if detected is None else "yolo"
    return result


ACHROMATIC_CHROMA = 12.0   # Lab a*b* distance from grey: black/grey/white volumes and walls


def is_achromatic(img_bgr: np.ndarray, point: tuple[int, int]) -> bool:
    lab = cv2.cvtColor(cv2.GaussianBlur(img_bgr, (5, 5), 0), cv2.COLOR_BGR2LAB)
    _, a, b = sample_color(lab, int(point[0]), int(point[1]))
    return math.hypot(float(a) - 128, float(b) - 128) < ACHROMATIC_CHROMA


def color_seeds(img_bgr: np.ndarray, tap: tuple[int, int], marks: list) -> list[tuple[int, int]]:
    """Which taps decide the route color.

    "color" taps win. Otherwise the main tap, unless it is on a grey/black/white surface
    (a shared volume that any route may start on): then the first colorful start/finish tap.
    """
    colors = [(x, y) for x, y, role in marks if role == "color"]
    if colors:
        return colors
    if is_achromatic(img_bgr, tap):
        colorful = [(x, y) for x, y, role in marks if role in ("start", "finish")
                    and not is_achromatic(img_bgr, (x, y))]
        if colorful:
            return colorful[:1]
    return [tap]


def _centroid(contour: np.ndarray) -> np.ndarray:
    m = cv2.moments(contour)
    if m["m00"] == 0:
        return contour.reshape(-1, 2).mean(axis=0).astype(float)
    return np.array([m["m10"] / m["m00"], m["m01"] / m["m00"]])


def _hold_under(point, pools: list[list[np.ndarray]]) -> np.ndarray | None:
    """The hold containing `point` (route holds first), else the nearest one within 25 px."""
    for pool in pools:
        inside = [c for c in pool if cv2.pointPolygonTest(c, point, False) >= 0]
        if inside:
            return min(inside, key=cv2.contourArea)
    near = [(-cv2.pointPolygonTest(c, point, True), i, c) for pool in pools for i, c in enumerate(pool)]
    near = [t for t in near if t[0] <= 25]
    return min(near, key=lambda t: t[:2])[2] if near else None


def _skip_tag(hold: np.ndarray, route: list) -> np.ndarray:
    """A tap on a start/finish tag (a small sticker beside the hold) means the hold next to it."""
    if len(route) < 3:
        return hold
    area = cv2.contourArea(hold)
    median = float(np.median([cv2.contourArea(c) for c in route]))
    if area >= 0.15 * median:
        return hold
    c0 = tuple(float(v) for v in _centroid(hold))
    reach = 2 * math.sqrt(max(area, 1.0)) + 20
    near = [(-cv2.pointPolygonTest(c, c0, True), cv2.contourArea(c), i) for i, c in enumerate(route)
            if c is not hold and cv2.contourArea(c) >= 0.3 * median]
    near = [t for t in near if t[0] <= reach]
    return route[min(near)[2]] if near else hold


def apply_marks(contours: list, detected: list, marks: list[tuple[int, int, str]],
                corridor: bool = True):
    """Keep the tapped start/finish holds, and with a finish, only holds along the route.

    Returns (route contours, {id(contour): role}).
    """
    route = list(contours)
    roles: dict[int, str] = {}
    keep: set[int] = set()
    anchors: dict[str, list[np.ndarray]] = {"start": [], "finish": []}
    for x, y, role in marks:
        hold = _hold_under((float(x), float(y)), [route, detected])
        if hold is None:
            continue
        hold = _skip_tag(hold, route)
        if all(hold is not c for c in route):
            route.append(hold)
        keep.add(id(hold))
        if role in anchors:   # "color" taps are kept as ordinary hand holds
            roles[id(hold)] = role
            anchors[role].append(_centroid(hold))
    if not (corridor and anchors["start"] and anchors["finish"]):
        return route, roles
    # Corridor around the start -> finish line: wide enough for side holds and feet below
    # the start, narrow enough to drop a same-color route a few metres away.
    a, b = np.mean(anchors["start"], axis=0), np.mean(anchors["finish"], axis=0)
    seg = b - a
    length = float(np.hypot(*seg)) or 1.0
    size = float(np.median([np.sqrt(cv2.contourArea(c)) for c in route]))
    half_width = 0.25 * length + 1.0 * size
    kept = []
    for c in route:
        if id(c) in keep:
            kept.append(c)
            continue
        p = _centroid(c) - a
        t = float(np.dot(p, seg)) / length ** 2
        side = abs(float(seg[0] * p[1] - seg[1] * p[0])) / length
        if -0.6 <= t <= 1.1 and side <= half_width:
            kept.append(c)
    return kept, roles


def _centroid_y(contour: np.ndarray) -> float:
    moments = cv2.moments(contour)
    return moments["m01"] / moments["m00"]


def reanalyze(img_bgr: np.ndarray, edits: list[dict], wall_angle: float = 0.0,
              climber_height_cm: float = 175.0, ape_index_cm: float = 0.0,
              route_height_m: float = 0.0) -> dict:
    """Analyze submitted polygons in the coordinate space returned by analyze."""
    return _analyze_edits(working_image(img_bgr, MAX_PHOTO_SIDE), edits, wall_angle,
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
        # Walls use different grids: square ~20 cm, or staggered/diamond where the nearest
        # hole is a diagonal (~14 cm) or a half step (~10 cm). Pick the spacing that makes
        # the route's median hold closest to a typical hold size (~15 cm), within 7-25 cm.
        longest = sorted(max(cv2.boundingRect(c)[2:]) for c in contours)
        median_px = longest[len(longest) // 2]
        best = None
        for spacing_cm in (20.0, 14.1, 10.0):
            ppc = grid["spacing_px"] / spacing_cm
            median_cm = median_px / ppc
            if 7 <= median_cm <= 25 and (best is None or abs(median_cm - 15) < abs(best[2] - 15)):
                best = (spacing_cm, ppc, median_cm)
        if best:
            spacing_cm, ppc, median_cm = best
            return ppc, {"source": f"bolt-hole grid (~{spacing_cm:g} cm spacing)",
                         "route_height_m": round(span_px / ppc / 100, 2),
                         "median_hold_cm": round(median_cm, 1), **grid, "px_per_cm": ppc,
                         "assumed_spacing_cm": spacing_cm}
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
            hold.pull_override = edit.get("pull_override")
            holds.append(hold)
        holds.sort(key=lambda h: -h.y)
        if auto_foot_frac is not None:
            if auto_foot_frac > 0:
                cutoff = holds[0].y - auto_foot_frac * span_px
                for hold in holds:
                    if hold.y > cutoff:
                        hold.role = "foot"
            infer_footholds(holds, px_per_cm)
            hands = [hold for hold in holds if hold.role != "foot"] or holds
            if not any(h.role == "start" for h in holds):   # tapped start/finish win
                hands[0].role = "start"
            if not any(h.role == "finish" for h in holds):
                hands[-1].role = "finish"
        route_cx = float(np.median([h.x for h in holds]))
        for hold in holds:
            pull_direction(hold, route_cx, wall_angle)
            if hold.role == "foot":
                hold.pull_label = "foothold: stand on it"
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
    data = {"holds": holds, "moves": [asdict(m) for m in result["moves"]],
            "grade": result["grade"], "warning": result.get("warning"),
            "candidates": result.get("candidates", []), "scale": result.get("scale")}
    if "detector" in result:
        data["detector"] = result["detector"]
    return data
