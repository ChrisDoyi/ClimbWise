"""Attempt check: compare a video of a climb with the route read from the wall.

Pipeline:
  1. Sample the clip at ~10 fps and line every frame up with a reference frame
     (ORB + homography), so a hand-held phone still works.
  2. Read the route from a clean background frame (median of the aligned frames removes
     the climber), using the same analysis as the photo mode.
  3. Run MediaPipe Pose on each frame. A hand or foot "uses" a hold when its keypoint
     stays inside (or within a few cm of) the hold polygon for >= 0.5 s
     (same contact rule as arXiv 2505.12854).
  4. Measure a few fundamentals: quiet feet (foot re-placements), straight arms while
     hanging, hips over feet, how high the climber got, and which move they came off.
  5. Pick ONE key mistake and ONE drill, plus one thing that went well.

Everything after step 3 works on plain keypoint arrays, so it is unit-tested without a
pose model (tests/test_attempt.py).
"""
from __future__ import annotations

import math
import os
import urllib.request
from dataclasses import dataclass, asdict, field
from pathlib import Path

import cv2
import numpy as np

from analyze import Hold, Move, analyze, order_hand_holds, reanalyze, wall_style, working_image

# MediaPipe Pose landmark indices. "left" is the climber's left, which is image left
# when the camera faces the wall (same convention as analyze.build_moves).
L_SHOULDER, R_SHOULDER, L_ELBOW, R_ELBOW, L_WRIST, R_WRIST = 11, 12, 13, 14, 15, 16
L_PINKY, R_PINKY, L_INDEX, R_INDEX, L_HIP, R_HIP = 17, 18, 19, 20, 23, 24
L_ANKLE, R_ANKLE, L_HEEL, R_HEEL, L_TOE, R_TOE = 27, 28, 29, 30, 31, 32
# Contact points, best first: fingertips (index + pinky) then wrist; toe then heel.
# Fingertips and toes touch the hold; the wrist and ankle sit 10-20 cm away (research, Dec 21).
LIMBS = {
    "left_hand": ((L_INDEX, L_PINKY), (L_WRIST,)),
    "right_hand": ((R_INDEX, R_PINKY), (R_WRIST,)),
    "left_foot": ((L_TOE,), (L_HEEL,)),
    "right_foot": ((R_TOE,), (R_HEEL,)),
}
SKELETON = [(11, 12), (11, 13), (13, 15), (12, 14), (14, 16), (11, 23), (12, 24), (23, 24),
            (23, 25), (25, 27), (24, 26), (26, 28), (27, 31), (28, 32)]

MIN_CONTACT_S = 0.5      # dwell time that counts as using a hold
GAP_S = 0.35             # foot dropouts inside one contact are bridged (short: a lifted foot is a re-placement)
GAP_S_HAND = 0.7         # hands are often hidden behind the body, so bridge longer (tuned on The Way Up)
CONTACT_MARGIN_CM = 6.0  # keypoints sit on the wrist/toe, a little off the hold itself
MIN_VIS = 0.5
# Filmed from behind, MediaPipe gives hands low visibility scores even when their position is
# right: on The Way Up (22 clips, 15 climbers) the median hand score during a labelled contact
# was 0.23, yet 60% of hand points were within 6 cm of the hold. See TESTING.md.
HAND_MIN_VIS = 0.05
KEEP_MARGIN = 1.6        # hysteresis: a contact starts within the margin, ends past 1.6x it
UNSEEN_FRAC = 0.2        # a limb unseen in more than this share of a move's frames is "not seen"

POSE_MODEL_URL = ("https://storage.googleapis.com/mediapipe-models/pose_landmarker/"
                  "pose_landmarker_full/float16/latest/pose_landmarker_full.task")
POSE_MODEL = Path(os.environ.get("POSE_MODEL", Path(__file__).parent / "models" / "pose_landmarker_full.task"))


@dataclass
class Frame:
    t: float               # seconds from the start of the clip
    kp: np.ndarray         # (33, 3): x px, y px (route image coords), visibility


@dataclass
class Contact:
    limb: str
    hold: int
    t0: float
    t1: float


@dataclass
class Finding:
    key: str
    title: str
    detail: str
    drill: str
    severity: float        # 0..1, used only to pick the one key mistake
    t: float | None = None  # a moment in the clip that shows it


DRILLS = {
    "quiet_feet": "Silent feet: climb three easy routes placing every foot without a sound, eyes on the "
                  "foothold until your toe is set. If you re-place a foot or it makes noise, restart the route.",
    "straight_arms": "Straight-arm traverse: traverse an easy wall for two minutes with both arms straight. "
                     "Move by bending your legs and turning your hips, and bend an arm only at the very end of a reach.",
    "hips_over_feet": "Hover hands: on an easy route, before every hand move lift that hand a few cm off the hold "
                      "and hold it there for two seconds. If you can't, move your hips over your feet until you can.",
    "flag": "Flag ladder: on an easy vertical route, do every move with the leg on the reaching side flagged "
            "out to the other side, so you feel how the flag stops the swing.",
    "drop knee": "Drop-knee repeats: on an easy overhang, do each move twice, once square and once dropping the "
                 "knee of the foot on the side you reach toward. Notice how much closer the hold gets.",
    "high step": "High-step stand-ups: put a foot at hip height on an easy wall, pull your hips over it and stand "
                 "up on that leg without pushing off the other foot. Five per leg.",
    "deadpoint": "Deadpoint ladder: on big holds, practise moves where you catch the next hold at the top of your "
                 "reach, the moment you stop rising. Start small and make the gap bigger each round.",
    "cross-through": "Cross-through drill: on an easy traverse, cross one hand over the other on every move and "
                     "turn your hips so the crossing arm stays close to the wall.",
    "match": "Match practice: on an easy route, match both hands on every hold, making room on the hold before "
             "the second hand arrives.",
    "static": "Lock-off and reach: on an easy route, pause for two seconds with the next hand just above its hold "
              "before grabbing it. Slow, controlled reaches build static strength.",
    "weight shift": "Hips side to side: on an easy slab or vertical wall, before each move shift your hips fully "
                    "over the foot you will stand on, then move. Exaggerate it.",
    "flow": "Two-second moves: on a route two grades below your max, count \"one, two\" for every move and grab "
            "the next hold by two. Rest only on straight arms with your hips in. Three routes, then try your project.",
    "toe hook": "Toe-hook hangs: on a steep wall, set a toe hook beside your hands and practise pulling with the "
                "top of your foot while you move one hand.",
}


# ------------------------------------------------------------ video and pose
SMALL_SIDE = 480    # alignment runs on small copies (pose doesn't: it loses ~5 points of hand F1 at 480)
FULL_KEEP = 40      # full-size frames kept for the wall image (the rest are dropped to save memory)


def iter_frames(path: str, fps: float = 10.0, max_s: float = 90.0):
    """Yield (index, time, frame) sampled at about `fps`, frames at analyze.working_image size."""
    cap = cv2.VideoCapture(path)
    if not cap.isOpened():
        raise ValueError("Could not read that video. Try an MP4 or MOV clip.")
    src_fps = cap.get(cv2.CAP_PROP_FPS) or 30.0
    if not 1 <= src_fps <= 480:
        src_fps = 30.0
    step = max(1, round(src_fps / fps))
    total = cap.get(cv2.CAP_PROP_FRAME_COUNT) or 0
    iter_frames.expected = min(total, max_s * src_fps) / step if total > 0 else 0
    i = n = 0
    try:
        while True:
            ok = cap.grab()
            if not ok or i / src_fps > max_s:
                break
            if i % step == 0:
                ok, frame = cap.retrieve()
                if ok:
                    yield n, i / src_fps, working_image(frame)
                    n += 1
            i += 1
    finally:
        cap.release()


def read_frames(path: str, fps: float = 10.0, max_s: float = 90.0, keep_full: int = FULL_KEEP):
    """Every sampled frame at SMALL_SIDE (for alignment), their times, and about `keep_full`
    evenly spread frames at full working size, {index: frame}, to read the route from.

    Holding every frame at full size took 2+ GB on a one-minute clip.
    """
    small, times, full, every = [], [], {}, None
    for n, t, work in iter_frames(path, fps, max_s):
        if every is None:
            exp = iter_frames.expected
            every = max(1, int(exp // keep_full)) if keep_full and exp else 1
        if keep_full and n % every == 0:
            full[n] = work
        small.append(working_image(work, SMALL_SIDE))
        times.append(t)
    if len(small) < 3:
        raise ValueError("That video is too short or could not be decoded.")
    return small, times, full


FAILED = "failed"   # align_frames marker: this frame couldn't be lined up (e.g. phone pointing at the floor)


def _sharpness(im: np.ndarray) -> float:
    return float(cv2.Laplacian(cv2.cvtColor(im, cv2.COLOR_BGR2GRAY), cv2.CV_64F).var())


def pick_reference(frames: list[np.ndarray], candidates=None) -> int:
    """The frame to read the route from and tap on: sharp and steady, from the middle of the clip.

    Clips usually start and end with the phone being set up or picked up (blurry, pointing at
    the floor), so frame 0 is a bad reference.
    """
    n = len(frames)
    lo, hi = (int(n * 0.15), max(int(n * 0.85), int(n * 0.15) + 1)) if n >= 10 else (0, n)
    best, best_score = lo, -1.0
    pool = np.linspace(lo, hi - 1, min(hi - lo, 30)).astype(int)
    if candidates:
        inside = [i for i in sorted(candidates) if lo <= i < hi]
        pool = inside or sorted(candidates)
    for i in pool:
        j = min(n - 1, i + 1) if i + 1 < n else max(0, i - 1)
        small = [cv2.resize(frames[k], (160, 120)).astype(np.float32) for k in (i, j)]
        motion = float(np.abs(small[0] - small[1]).mean())
        score = _sharpness(frames[i]) / (1.0 + motion)
        if score > best_score:
            best, best_score = int(i), score
    return best


def _match(kf, df, kr, dr, matcher, scale: float):
    """Homography from one frame's ORB features to another's (small pixels) and its inlier count."""
    if df is None or dr is None or len(kf) < 20 or len(kr) < 20:
        return None, 0
    matches = sorted(matcher.match(df, dr), key=lambda m: m.distance)[:300]
    if len(matches) < 20:
        return None, 0
    src = np.float32([kf[m.queryIdx].pt for m in matches])
    dst = np.float32([kr[m.trainIdx].pt for m in matches])
    H, inliers = cv2.findHomography(src, dst, cv2.RANSAC, 4.0 / max(1.0, scale) ** 0.5)
    if H is None or inliers.sum() < 15:
        return None, 0
    return H, int(inliers.sum())


STRONG_MATCH = 60   # inliers; below this, also try going through the neighbouring frame


def align_frames(frames: list[np.ndarray], ref_index: int = 0, scale: float = 1.0) -> list:
    """Homography from each frame to the reference frame, in full-size pixels (`scale` = full/small).

    None = same view as the reference (fixed camera), a 3x3 array = camera moved,
    FAILED = no reliable match (the frame is left out of pose and background).
    Frames are worked outward from the reference. When a frame barely overlaps the reference
    (the phone tilted up to follow the climber), it is matched to its already-aligned neighbour
    and the two homographies are chained.
    """
    orb = cv2.ORB_create(800)   # at SMALL_SIDE: ~1 px error on a handheld test, half the time of 1500
    matcher = cv2.BFMatcher(cv2.NORM_HAMMING, crossCheck=True)
    feats = [orb.detectAndCompute(cv2.cvtColor(f, cv2.COLOR_BGR2GRAY), None) for f in frames]
    kr, dr = feats[ref_index]
    n = len(frames)
    small_h: list = [None] * n          # frame -> reference, small pixels; None = not aligned
    small_h[ref_index] = np.eye(3)
    if dr is None or len(kr) < 20:
        return [None] * n
    for order in (range(ref_index + 1, n), range(ref_index - 1, -1, -1)):
        prev = ref_index
        for i in order:
            kf, df = feats[i]
            H, inl = _match(kf, df, kr, dr, matcher, scale)
            if inl < STRONG_MATCH and prev != ref_index:
                Hn, inl_n = _match(kf, df, *feats[prev], matcher, scale)
                if Hn is not None and inl_n > max(inl, 30):
                    H, inl = small_h[prev] @ Hn, inl_n
            if H is not None:
                small_h[i], prev = H, i
    S = np.diag([scale, scale, 1.0])
    out: list = []
    for i, (f, H) in enumerate(zip(frames, small_h)):
        if i == ref_index:
            out.append(None)
            continue
        if H is None:
            out.append(FAILED)
            continue
        H = S @ H @ np.linalg.inv(S)
        # Ignore sub-pixel jitter: treat a near-identity homography as a fixed camera.
        fw, fh = f.shape[1] * scale, f.shape[0] * scale
        corners = np.float32([[0, 0], [fw, 0], [0, fh], [fw, fh]])
        moved = cv2.perspectiveTransform(corners[None], H)[0]
        shift = np.abs(moved - corners).max()
        quad = moved[[0, 1, 3, 2]]
        area = abs(cv2.contourArea(quad)) / (fw * fh)
        if shift > 1.5 * max(fw, fh) or not 0.33 < area < 3 or not cv2.isContourConvex(quad):
            out.append(FAILED)   # wildly warped: a bad match, not a real view
        else:
            out.append(None if shift < 2 else H)
    return out


def background_frame(full: dict, homs: list, ref_index: int) -> np.ndarray:
    """Median of the aligned full-size frames: the moving climber disappears, the wall stays."""
    ref = full[ref_index]
    h, w = ref.shape[:2]
    good = [i for i in sorted(full) if not (isinstance(homs[i], str) and homs[i] == FAILED)]
    idx = [good[k] for k in np.linspace(0, len(good) - 1, min(len(good), 25)).astype(int)]
    stack = [full[i] if homs[i] is None else cv2.warpPerspective(full[i], homs[i], (w, h),
                                                                   borderMode=cv2.BORDER_REPLICATE)
             for i in idx]
    med = np.median(np.stack(stack), axis=0).astype(np.uint8)

    # A badly aligned median comes out blurry; fall back to the reference frame then.
    return med if len(idx) >= 3 and _sharpness(med) > 0.5 * _sharpness(ref) else ref


def ensure_pose_model() -> Path:
    if not POSE_MODEL.exists():
        POSE_MODEL.parent.mkdir(parents=True, exist_ok=True)
        tmp = POSE_MODEL.with_suffix(".part")
        # Google-hosted, Apache 2.0. Use certifi's CA list: python.org builds on macOS often
        # have no system certificates and fail with CERTIFICATE_VERIFY_FAILED.
        import ssl
        try:
            import certifi
            ctx = ssl.create_default_context(cafile=certifi.where())
        except ImportError:
            ctx = ssl.create_default_context()
        try:
            with urllib.request.urlopen(POSE_MODEL_URL, context=ctx, timeout=60) as r, open(tmp, "wb") as out:
                out.write(r.read())
        except OSError as exc:
            tmp.unlink(missing_ok=True)
            raise RuntimeError(
                f"Couldn't download the pose model ({exc}). Run: python download_pose_model.py, "
                f"or save {POSE_MODEL_URL} as {POSE_MODEL}") from exc
        tmp.replace(POSE_MODEL)
    return POSE_MODEL


def run_pose(frames: list[np.ndarray], times: list[float],
             homs: list[np.ndarray | None]) -> list[Frame]:
    """MediaPipe PoseLandmarker on each frame; keypoints mapped into the reference frame."""
    try:
        import mediapipe as mp
        from mediapipe.tasks.python import BaseOptions, vision
    except ImportError as exc:
        raise RuntimeError("Video mode needs MediaPipe: pip install -r requirements.txt") from exc
    opts = vision.PoseLandmarkerOptions(
        base_options=BaseOptions(model_asset_path=str(ensure_pose_model())),
        running_mode=vision.RunningMode.VIDEO, num_poses=1,
        min_pose_detection_confidence=0.4, min_tracking_confidence=0.4)
    out = []
    with vision.PoseLandmarker.create_from_options(opts) as lm:
        for f, t, H in zip(frames, times, homs):
            rgb = cv2.cvtColor(f, cv2.COLOR_BGR2RGB)
            res = lm.detect_for_video(mp.Image(image_format=mp.ImageFormat.SRGB, data=rgb), int(t * 1000))
            if not res.pose_landmarks:
                continue
            h, w = f.shape[:2]
            kp = np.array([[p.x * w, p.y * h, p.visibility] for p in res.pose_landmarks[0]], np.float32)
            if H is not None:
                kp[:, :2] = cv2.perspectiveTransform(kp[None, :, :2], H)[0]
            out.append(Frame(t, kp))
    return out


# ------------------------------------------------------------ contacts
def limb_point(kp: np.ndarray, limb: str) -> tuple[float, float] | None:
    vis = HAND_MIN_VIS if limb.endswith("hand") else MIN_VIS
    for group in LIMBS[limb]:
        idx = [i for i in group if kp[i, 2] >= vis]
        if idx:
            return float(kp[idx, 0].mean()), float(kp[idx, 1].mean())
    return None


def _near_hold(pt, hold: Hold, margin_px: float) -> bool:
    poly = np.asarray(hold.contour, np.float32).reshape(-1, 1, 2)
    return cv2.pointPolygonTest(poly, pt, True) >= -margin_px


def _hold_at(pt, holds: list[Hold], margin_px: float) -> int | None:
    best, best_d = None, -margin_px
    for h in holds:
        poly = np.asarray(h.contour, np.float32).reshape(-1, 1, 2)
        d = cv2.pointPolygonTest(poly, pt, True)   # > 0 inside, < 0 outside (distance)
        if d >= best_d:
            best, best_d = h.id, d
    return best


def find_contacts(frames: list[Frame], holds: list[Hold], px_per_cm: float) -> list[Contact]:
    """Runs of frames where a limb stays on one hold for >= MIN_CONTACT_S."""
    margin = CONTACT_MARGIN_CM * px_per_cm
    by_id = {h.id: h for h in holds}
    contacts = []
    for limb in LIMBS:
        gap = GAP_S_HAND if limb.endswith("hand") else GAP_S
        run: list = []   # [hold, t0, t_last]

        def close():
            if run and run[2] - run[1] >= MIN_CONTACT_S - 1e-6:
                contacts.append(Contact(limb, run[0], round(run[1], 2), round(run[2], 2)))
        for f in frames:
            pt = limb_point(f.kp, limb)
            if pt and run and _near_hold(pt, by_id[run[0]], KEEP_MARGIN * margin):
                hold = run[0]   # still on it: a little jitter doesn't end the contact
            else:
                hold = _hold_at(pt, holds, margin) if pt else None
            if hold is not None and run and hold == run[0] and f.t - run[2] <= gap:
                run[2] = f.t
                continue
            if hold is None and run and f.t - run[2] <= gap:
                continue
            close()
            run = [hold, f.t, f.t] if hold is not None else []
        close()
    contacts.sort(key=lambda c: (c.t0, c.limb))
    return contacts


DWELL_CM = 8          # a hand that stays within this radius for MIN_CONTACT_S is holding something
OFF_ROUTE_FRAC = 0.4  # under this share of hand holds on the tapped route = probably another route.
#   The Way Up: own route 0.59-0.97 (median 0.81), the other route on the same wall 0.08-0.42.


def hand_dwells(frames: list[Frame], px_per_cm: float) -> list[tuple[str, float, float, float, float]]:
    """Places a hand stayed still on the wall, route or not: (limb, x, y, t0, t1).

    Hands hanging below the hips (standing before the climb, shaking out) don't count.
    """
    radius = DWELL_CM * px_per_cm
    out = []
    for limb in ("left_hand", "right_hand"):
        run: list = []   # points of the current dwell: (t, x, y)

        def close():
            if run and run[-1][0] - run[0][0] >= MIN_CONTACT_S - 1e-6:
                xs, ys = [p[1] for p in run], [p[2] for p in run]
                out.append((limb, float(np.median(xs)), float(np.median(ys)), run[0][0], run[-1][0]))
        for f in frames:
            pt = limb_point(f.kp, limb)
            hips = f.kp[[L_HIP, R_HIP]]
            if pt is not None and hips[:, 2].min() >= MIN_VIS and pt[1] > hips[:, 1].mean():
                pt = None   # hand below the hips
            if pt is None:
                if run and f.t - run[-1][0] > GAP_S_HAND:
                    close()
                    run = []
                continue
            if run and np.hypot(pt[0] - run[0][1], pt[1] - run[0][2]) <= radius and f.t - run[-1][0] <= GAP_S_HAND:
                run.append((f.t, *pt))
                continue
            close()
            run = [(f.t, *pt)]
        close()
    return sorted(out, key=lambda d: d[3])


def off_route(frames: list[Frame], holds: list[Hold], px_per_cm: float) -> dict | None:
    """When the climber held on to lots of things but few were on the tapped route, they were
    probably on another route (a tap on the wrong color): say so instead of reporting a fall."""
    dwells = hand_dwells(frames, px_per_cm)
    if len(dwells) < 4:
        return None
    margin = CONTACT_MARGIN_CM * px_per_cm
    on = sum(_hold_at((x, y), holds, margin) is not None for _, x, y, _, _ in dwells)
    if on / len(dwells) >= OFF_ROUTE_FRAC:
        return None
    return {"hand_holds": len(dwells), "on_route": on}


def route_from_contacts(holds: list[Hold], contacts: list[Contact]) -> set[int]:
    """Hold IDs on the route: tapped start/finish, every hold the climber used, and same-color
    holds close to the path start -> used hand holds (in time order) -> finish."""
    by_id = {h.id: h for h in holds}
    starts = [h for h in holds if h.role == "start"]
    finishes = [h for h in holds if h.role == "finish"]
    used = {c.hold for c in contacts}
    hand_path = []
    for c in sorted((c for c in contacts if c.limb.endswith("hand")), key=lambda c: c.t0):
        if c.hold not in hand_path and by_id[c.hold].role not in ("start", "finish"):
            hand_path.append(c.hold)
    if not starts or not finishes:
        return {h.id for h in holds}
    pts = [np.mean([[h.x, h.y] for h in starts], axis=0)]
    pts += [np.array([by_id[i].x, by_id[i].y]) for i in hand_path]
    pts.append(np.mean([[h.x, h.y] for h in finishes], axis=0))
    seg_lens = [float(np.hypot(*(b - a))) for a, b in zip(pts, pts[1:])]
    size = float(np.median([math.sqrt(h.area) for h in holds]))
    half = 0.25 * max(seg_lens) + size
    keep = {h.id for h in starts + finishes} | used
    for h in holds:
        p = np.array([h.x, h.y])
        for a, b in zip(pts, pts[1:]):
            d = b - a
            t = 0.0 if not d.any() else float(np.clip(np.dot(p - a, d) / np.dot(d, d), 0, 1))
            if np.hypot(*(p - (a + t * d))) <= half:
                keep.add(h.id)
                break
    return keep


# ------------------------------------------------------------ fundamentals
def _angle(a, b, c) -> float:
    v1, v2 = a - b, c - b
    cos = float(np.dot(v1, v2) / (np.linalg.norm(v1) * np.linalg.norm(v2) + 1e-9))
    return math.degrees(math.acos(max(-1.0, min(1.0, cos))))


def _on(contacts: list[Contact], limb: str, t: float) -> int | None:
    for c in contacts:
        if c.limb == limb and c.t0 <= t <= c.t1:
            return c.hold
    return None


def foot_readjustments(contacts: list[Contact]) -> int:
    """A foot that leaves a hold and comes back to it within 2 s was re-placed (not quiet)."""
    n = 0
    for limb in ("left_foot", "right_foot"):
        seq = [c for c in contacts if c.limb == limb]
        for a, b in zip(seq, seq[1:]):
            if b.hold == a.hold and b.t0 - a.t1 <= 2.0:
                n += 1
    return n


def static_frames(frames: list[Frame], contacts: list[Contact], need_feet: int) -> list[Frame]:
    """Frames where both hands (and `need_feet` feet) are on holds: the climber is set, not moving."""
    out = []
    for f in frames:
        if _on(contacts, "left_hand", f.t) is None or _on(contacts, "right_hand", f.t) is None:
            continue
        feet = sum(_on(contacts, l, f.t) is not None for l in ("left_foot", "right_foot"))
        if feet >= need_feet:
            out.append(f)
    return out


def elbow_angles(frames: list[Frame]) -> list[float]:
    """Mean of both elbow angles per frame (180 = straight)."""
    out = []
    for f in frames:
        kp = f.kp
        if min(kp[[L_SHOULDER, L_ELBOW, L_WRIST, R_SHOULDER, R_ELBOW, R_WRIST], 2]) < MIN_VIS:
            continue
        left = _angle(kp[L_SHOULDER, :2], kp[L_ELBOW, :2], kp[L_WRIST, :2])
        right = _angle(kp[R_SHOULDER, :2], kp[R_ELBOW, :2], kp[R_WRIST, :2])
        out.append((left + right) / 2)
    return out


def hips_outside_feet(frames: list[Frame]) -> list[float]:
    """How far the hip centre sits outside the span between the feet, in shoulder widths."""
    out = []
    for f in frames:
        kp = f.kp
        if min(kp[[L_HIP, R_HIP, L_SHOULDER, R_SHOULDER], 2]) < MIN_VIS:
            continue
        feet = [p for p in (limb_point(kp, "left_foot"), limb_point(kp, "right_foot")) if p]
        if len(feet) < 2:
            continue
        hip_x = (kp[L_HIP, 0] + kp[R_HIP, 0]) / 2
        shoulder = max(abs(kp[L_SHOULDER, 0] - kp[R_SHOULDER, 0]), 1.0)
        lo, hi = min(p[0] for p in feet), max(p[0] for p in feet)
        out.append(max(0.0, lo - hip_x, hip_x - hi) / shoulder)
    return out


# ------------------------------------------------------------ judging
def judge(frames: list[Frame], contacts: list[Contact], holds: list[Hold], moves: list[Move],
          wall_angle: float) -> dict:
    style = wall_style(wall_angle)
    hands = order_hand_holds(holds)
    rank = {h.id: i for i, h in enumerate(hands)}
    hand_contacts = [c for c in contacts if c.limb.endswith("hand") and c.hold in rank]
    used = []
    for c in hand_contacts:
        if c.hold not in [u["hold"] for u in used]:
            used.append({"hold": c.hold, "hand": c.limb.split("_")[0], "t": c.t0})
    best = max((rank[u["hold"]] for u in used), default=-1)
    finish = hands[-1].id if hands else None
    topped = finish is not None and any(c.hold == finish for c in hand_contacts)
    hand_moves = max(1, len(used) - 2)

    # Compare with the suggested beta: which hand went to each hold, and which holds were skipped.
    beta_hand = {m.to: m.hand for m in moves}
    swapped = [u["hold"] for u in used if beta_hand.get(u["hold"]) not in (None, u["hand"])]
    skipped = [h.id for h in hands[:best + 1] if h.id not in {u["hold"] for u in used}
               and h.role not in ("start",)]
    readjust = foot_readjustments(contacts)
    foot_moves = sum(c.limb.endswith("foot") for c in contacts)

    set_frames = static_frames(frames, contacts, need_feet=1)
    elbows = elbow_angles(set_frames)
    elbow_med = float(np.median(elbows)) if len(elbows) >= 5 else None
    hips = hips_outside_feet(static_frames(frames, contacts, need_feet=2))
    hips_off = float(np.mean([d > 0.35 for d in hips])) if len(hips) >= 5 else None

    pm = per_move(frames, contacts, holds)
    # Say when it can't see, instead of guessing (research, Dec 21).
    unseen = {limb.replace("_", " "): round(sum(limb_point(f.kp, limb) is None for f in frames) / max(1, len(frames)), 2)
              for limb in LIMBS}
    hidden = [f"{name} ({frac:.0%} of frames)" for name, frac in unseen.items() if frac > UNSEEN_FRAC]
    feet_hidden = max(unseen["left foot"], unseen["right foot"])
    feet_note = " Your feet were hard to see, so this count may be off." if feet_hidden > UNSEEN_FRAC else ""
    feet_trust = 0.3 if feet_hidden > 0.5 else 1.0

    findings: list[Finding] = []
    reached_moves = [m for m in pm if m["reached"] and m["active_s"] is not None]
    slow = [m for m in reached_moves if m["slow"]]
    if slow and (len(slow) >= 2 or len(slow) == len(reached_moves)):
        worst = max(slow, key=lambda m: m["active_s"])
        avg = sum(m["active_s"] for m in reached_moves) / len(reached_moves)
        findings.append(Finding(
            "flow", "Keep moving",
            f"Move {worst['move']} took {worst['active_s']:.1f} s and your moves averaged {avg:.1f} s "
            f"({len(slow)} over {SLOW_MOVE_S:.0f} s). Aim for about 2 s a move: hanging around burns grip. "
            "Pauses on straight arms with your hips in count as rests, not stalls.",
            # ~2 s a move is the coaching target, but slow climbers are common (labelled Way Up clips:
            # median 3.8 s between new hand holds), so this only wins when the pace is clearly slow.
            # Capped below clear form faults: slowness is often a symptom of them.
            DRILLS["flow"], float(min(0.6, max(0.0, avg - 2.0) / 6.0 + len(slow) / max(1, len(reached_moves)) * 0.3)),
            round(worst["t"] - worst["seconds"], 1) if worst["t"] is not None else None))
    if readjust:
        rate = readjust / hand_moves
        findings.append(Finding(
            "quiet_feet", "Quiet feet",
            f"You re-placed a foot {readjust} time{'s' if readjust > 1 else ''} in {len(used)} hand holds. "
            "Look at each foothold until your toe is on it, then leave it there." + feet_note,
            DRILLS["quiet_feet"], min(1.0, rate / 1.2) * feet_trust,
            _readjust_time(contacts)))
    if elbow_med is not None and style in ("vertical", "overhang", "roof") and elbow_med < 145:
        sev = min(1.0, (145 - elbow_med) / 40) * (1.0 if style != "vertical" else 0.7)
        findings.append(Finding(
            "straight_arms", "Hang on straight arms",
            f"When you were set on holds your elbows averaged about {elbow_med:.0f}\u00b0 "
            "(180 is straight). Bent arms burn out fast; hang from your skeleton and let your legs do the moving.",
            DRILLS["straight_arms"], sev, _worst_time(set_frames, elbows, low=True)))
    if hips_off is not None and style in ("slab", "vertical") and hips_off > 0.3:
        findings.append(Finding(
            "hips_over_feet", "Hips over your feet",
            f"With both feet on, your hips were outside your feet {hips_off:.0%} of the time. "
            "On a vertical wall that puts your weight on your arms; shift your hips over the foot you stand on.",
            DRILLS["hips_over_feet"], min(1.0, hips_off * 1.2) * feet_trust))
    if not topped and hands and best + 1 < len(hands):
        nxt = hands[best + 1]
        mv = next((m for m in moves if m.to == nxt.id), None)
        tech = mv.technique if mv else ""
        drill = DRILLS.get(tech.split(" /")[0], DRILLS["static"])
        findings.append(Finding(
            "crux", f"Came off going to hold {nxt.id}",
            (f"Your highest hold was {hands[best].id}. " if best >= 0 else "") +
            (f"Suggested beta for the next move: {mv.hint}." if mv else ""),
            drill, 0.5, used[-1]["t"] if used else None))

    key = max(findings, key=lambda f: f.severity) if findings else None
    if key and key.severity < 0.3:
        key = None
    good = _went_well(topped, readjust, elbow_med, hips_off, used, hands, style)
    return {
        "topped": topped,
        "reached": f"{best + 1} of {len(hands)} hand holds" if hands else "no holds",
        "hand_sequence": used,
        "beta_hand_swaps": swapped,
        "skipped_holds": skipped,
        "foot_placements": foot_moves,
        "foot_readjustments": readjust,
        "median_elbow_deg": None if elbow_med is None else round(elbow_med),
        "hips_outside_feet_frac": None if hips_off is None else round(hips_off, 2),
        "key_mistake": asdict(key) if key else None,
        "went_well": good,
        "all_findings": [asdict(f) for f in sorted(findings, key=lambda f: -f.severity)],
        "per_move": pm,
        "unseen": unseen,
        "visibility_note": ("Couldn't see your " + ", ".join(hidden) + ". Film from further back with your "
                            "whole body in view." if hidden else None),
    }


def _replacements(contacts: list[Contact], t0: float, t1: float) -> int:
    n = 0
    for limb in ("left_foot", "right_foot"):
        seq = [c for c in contacts if c.limb == limb]
        n += sum(1 for a, b in zip(seq, seq[1:])
                 if b.hold == a.hold and b.t0 - a.t1 <= 2.0 and t0 < b.t0 <= t1)
    return n


SLOW_MOVE_S = 4.0     # coaches aim for ~2 s per move in the gym; flag moves over 4 s (rests excluded)
STILL_SPEED = 0.15    # hip speed below this many body heights per second = paused


def unseen_limbs(window: list[Frame]) -> list[str]:
    """Limbs the pose model couldn't see in more than UNSEEN_FRAC of these frames."""
    if not window:
        return []
    out = []
    for limb in LIMBS:
        missing = sum(limb_point(f.kp, limb) is None for f in window) / len(window)
        if missing > UNSEEN_FRAC:
            out.append(limb.replace("_", " "))
    return out


def body_height(frames: list[Frame]) -> float:
    """Shoulders-to-ankles length x 1.25 (px), median over frames: a scale for speeds."""
    vals = []
    for f in frames:
        kp = f.kp
        if min(kp[[L_SHOULDER, R_SHOULDER, L_ANKLE, R_ANKLE], 2]) >= MIN_VIS:
            sh = (kp[L_SHOULDER, :2] + kp[R_SHOULDER, :2]) / 2
            an = (kp[L_ANKLE, :2] + kp[R_ANKLE, :2]) / 2
            vals.append(float(np.hypot(*(sh - an))) * 1.25)
    return float(np.median(vals)) if vals else 0.0


def pauses(window: list[Frame], contacts: list[Contact], body: float) -> tuple[float, float]:
    """Seconds paused in a move, split into rests (still, both hands on, straight arms)
    and stalls (still but not resting: bent arms, re-gripping, fiddling with feet)."""
    rest = stall = 0.0
    if body <= 0:
        return rest, stall
    for a, b in zip(window, window[1:]):
        if min(a.kp[[L_HIP, R_HIP], 2].min(), b.kp[[L_HIP, R_HIP], 2].min()) < MIN_VIS:
            continue
        dt = b.t - a.t
        if not 0 < dt <= 0.5:
            continue
        hip_a = (a.kp[L_HIP, :2] + a.kp[R_HIP, :2]) / 2
        hip_b = (b.kp[L_HIP, :2] + b.kp[R_HIP, :2]) / 2
        if np.hypot(*(hip_b - hip_a)) / dt / body >= STILL_SPEED:
            continue
        both = _on(contacts, "left_hand", b.t) is not None and _on(contacts, "right_hand", b.t) is not None
        elbows = elbow_angles([b])
        if both and elbows and elbows[0] >= 150:
            rest += dt
        else:
            stall += dt
    return round(rest, 1), round(stall, 1)


def per_move(frames: list[Frame], contacts: list[Contact], holds: list[Hold]) -> list[dict]:
    """Measured facts for each move (= reaching the next hand hold in route order).

    Moves are numbered along the route, so two attempts on the same problem line up
    move by move (see compare_attempts).
    """
    hands = order_hand_holds(holds)
    starts = [h for h in hands if h.role == "start"] or hands[:1]
    body = body_height(frames)
    first_touch: dict[int, float] = {}
    for c in sorted((c for c in contacts if c.limb.endswith("hand")), key=lambda c: c.t0):
        first_touch.setdefault(c.hold, c.t0)
    start_ts = [first_touch[h.id] for h in starts if h.id in first_touch]
    t_prev = max(start_ts) if start_ts else (frames[0].t if frames else 0.0)
    out = []
    for k, h in enumerate(hands[len(starts):], 1):
        t = first_touch.get(h.id)
        row = {"move": k, "hold": h.id, "reached": t is not None, "t": t, "seconds": None,
               "foot_replacements": None, "foot_placements": None, "hips_outside_frac": None,
               "elbow_deg": None, "rest_s": None, "stall_s": None, "active_s": None, "slow": False,
               "unseen": []}
        if t is not None and t >= t_prev:
            window = [f for f in frames if t_prev < f.t <= t]
            rest, stall = pauses(window, contacts, body)
            row.update(rest_s=rest, stall_s=stall, unseen=unseen_limbs(window),
                       active_s=round(max(0.0, t - t_prev - rest), 1),
                       slow=t - t_prev - rest > SLOW_MOVE_S)
            hips = hips_outside_feet(static_frames(window, contacts, need_feet=2))
            elbows = elbow_angles(static_frames(window, contacts, need_feet=1))
            row.update(
                seconds=round(t - t_prev, 1),
                foot_replacements=_replacements(contacts, t_prev, t),
                foot_placements=sum(1 for c in contacts if c.limb.endswith("foot") and t_prev < c.t0 <= t),
                hips_outside_frac=round(float(np.mean([d > 0.35 for d in hips])), 2) if len(hips) >= 3 else None,
                elbow_deg=round(float(np.median(elbows))) if len(elbows) >= 3 else None)
            t_prev = t
        out.append(row)
    # Unreached moves below the high point were skipped; the first one above it is where
    # the climber came off (unless they topped).
    high = max((i for i, r in enumerate(out) if r["reached"]), default=-1)
    for i, r in enumerate(out):
        r["status"] = ("done" if r["reached"] else "skipped" if i < high
                       else "came off" if i == high + 1 else "not reached")
    return out


def compare_attempts(a: dict, b: dict) -> dict:
    """Compare two verdicts (e.g. a fall and a send) move by move.

    `a` is the earlier/reference attempt, `b` the newer one. Returns per-move deltas and
    the single biggest difference in plain words.
    """
    rows, notes = [], []
    def clean(v: dict) -> dict:   # verdicts come back from the browser: keep only sane rows
        out = {}
        for m in v.get("per_move") or []:
            if isinstance(m, dict) and isinstance(m.get("move"), int) and 0 < m["move"] < 200:
                out[m["move"]] = {k: (m.get(k) if isinstance(m.get(k), (int, float)) else None)
                                  for k in ("seconds", "foot_replacements", "hips_outside_frac", "elbow_deg")}
                out[m["move"]]["reached"] = m.get("reached") is True
        return out
    moves_a, moves_b = clean(a), clean(b)
    for k in sorted(set(moves_a) | set(moves_b)):
        ma, mb = moves_a.get(k, {}), moves_b.get(k, {})
        row = {"move": k, "reached": [bool(ma.get("reached")), bool(mb.get("reached"))]}
        if not (ma.get("reached") or mb.get("reached")):
            continue   # neither attempt got here
        for key in ("seconds", "foot_replacements", "hips_outside_frac", "elbow_deg"):
            row[key] = [ma.get(key), mb.get(key)]
        rows.append(row)
        if row["reached"] == [False, True]:
            notes.append((3.0, k, f"Move {k}: you got it this time and came off there before."))
        elif row["reached"] == [True, False]:
            notes.append((2.5, k, f"Move {k}: you came off here this time but did it before."))
        sa, sb = row["seconds"]
        if sa is not None and sb is not None and abs(sa - sb) >= 1.5:
            faster = sb < sa
            notes.append((min(abs(sa - sb) / 3, 2.0), k,
                          f"Move {k}: {abs(sa - sb):.1f} s {'faster' if faster else 'slower'} ({sa:.1f} -> {sb:.1f} s)."))
        fa, fb = row["foot_replacements"]
        if fa is not None and fb is not None and fa != fb:
            notes.append((0.8 * abs(fa - fb), k,
                          f"Move {k}: foot re-placements {fa} -> {fb}" + (" (quieter feet)." if fb < fa else ".")))
        ha, hb = row["hips_outside_frac"]
        if ha is not None and hb is not None and abs(ha - hb) >= 0.3:
            notes.append((abs(ha - hb) * 2, k,
                          f"Move {k}: hips outside your feet {ha:.0%} -> {hb:.0%} of the time."))
    notes.sort(key=lambda n: -n[0])
    total = [sum(m["seconds"] or 0 for m in moves.values()) for moves in (moves_a, moves_b)]
    return {
        "moves": rows,
        "topped": [bool(a.get("topped")), bool(b.get("topped"))],
        "reached": [a.get("reached"), b.get("reached")],
        "foot_readjustments": [a.get("foot_readjustments"), b.get("foot_readjustments")],
        "climb_seconds": [round(total[0], 1), round(total[1], 1)],
        "biggest_difference": notes[0][2] if notes else "The two attempts look about the same, move by move.",
        "differences": [n[2] for n in notes[:5]],
    }


def _readjust_time(contacts: list[Contact]) -> float | None:
    for limb in ("left_foot", "right_foot"):
        seq = [c for c in contacts if c.limb == limb]
        for a, b in zip(seq, seq[1:]):
            if b.hold == a.hold and b.t0 - a.t1 <= 2.0:
                return b.t0
    return None


def _worst_time(frames: list[Frame], values: list[float], low: bool) -> float | None:
    if not values or len(values) != len(frames):
        return None
    i = int(np.argmin(values) if low else np.argmax(values))
    return frames[i].t


def _went_well(topped, readjust, elbow_med, hips_off, used, hands, style) -> str:
    if topped and readjust == 0:
        return "You sent it with quiet feet: no foot re-placements."
    if topped:
        return "You reached the finish hold."
    if readjust == 0 and len(used) >= 2:
        return "Quiet feet: you never re-placed a foot."
    if elbow_med is not None and elbow_med >= 150 and style != "slab":
        return "You hung on straight arms when you were set."
    if hips_off is not None and hips_off <= 0.15:
        return "Your hips stayed over your feet."
    if used:
        return f"You got established and used {len(used)} hand holds."
    return "Keep filming: the next clip will be easier to read if your whole body is in view."


# ------------------------------------------------------------ drawing
def draw_overlay(base: np.ndarray, frame: Frame | None, contacts: list[Contact], holds: list[Hold]) -> np.ndarray:
    out = base.copy()
    s = max(out.shape[:2]) / 1000
    by_id = {h.id: h for h in holds}
    colors = {"left_hand": (255, 160, 0), "right_hand": (0, 140, 255),
              "left_foot": (255, 255, 0), "right_foot": (0, 220, 255)}
    for c in contacts:   # one dot per contact, numbered in order for hands
        h = by_id.get(c.hold)
        if h is None:
            continue
        off = {"left_hand": (-1, -1), "right_hand": (1, -1), "left_foot": (-1, 1), "right_foot": (1, 1)}[c.limb]
        p = (int(h.x + off[0] * 8 * s), int(h.y + off[1] * 8 * s))
        cv2.circle(out, p, max(3, int(6 * s)), colors[c.limb], -1, cv2.LINE_AA)
    if frame is not None:
        kp = frame.kp
        for a, b in SKELETON:
            if kp[a, 2] >= MIN_VIS and kp[b, 2] >= MIN_VIS:
                cv2.line(out, (int(kp[a, 0]), int(kp[a, 1])), (int(kp[b, 0]), int(kp[b, 1])),
                         (60, 255, 60), max(2, int(3 * s)), cv2.LINE_AA)
    return out


# ------------------------------------------------------------ entry point
def reference_view(video_path: str):
    """Small frames, times, homographies (full-size pixels), and the clean wall image to tap on."""
    small, times, full = read_frames(video_path)
    ref = pick_reference(small, candidates=list(full))
    scale = full[ref].shape[1] / small[ref].shape[1]
    homs = align_frames(small, ref, scale)
    return small, times, homs, background_frame(full, homs, ref)


def check_attempt(video_path: str, tap: tuple[float, float], wall_angle: float = 0.0,
                  climber_height_cm: float = 175.0, ape_index_cm: float = 0.0,
                  route_height_m: float = 0.0, pose_fn=run_pose,
                  marks: list[tuple[float, float, str]] | None = None, view=None) -> dict:
    """tap and marks are in 0..1 on the image returned by reference_view (/api/attempt/frame).

    `view` = (times, homs, bg) kept from that earlier call, so the clip isn't aligned twice.
    Pose then streams through the clip at full size without holding every frame in memory.
    """
    if view is None:
        _, times, homs, bg = reference_view(video_path)
    else:
        times, homs, bg = view
    h, w = bg.shape[:2]
    px_marks = [(int(x * w), int(y * h), role) for x, y, role in marks] if marks else None
    has_finish = bool(px_marks) and any(role == "finish" for _, _, role in px_marks)
    # With a finish tap, read the color route WITHOUT the straight start->finish corridor first:
    # the climber's own hand placements then show where the route really goes (routes zig-zag).
    route = analyze(bg, (int(tap[0] * w), int(tap[1] * h)), wall_angle, climber_height_cm,
                    ape_index_cm, route_height_m, marks=px_marks, corridor=not has_finish)
    holds, ppc = route["holds"], route["px_per_cm"]
    if not holds:
        raise ValueError(route.get("warning") or "No route found at that tap.")
    keep = [i for i, H in enumerate(homs) if not (isinstance(H, str) and H == FAILED)]
    wanted = set(keep)
    stream = (f for n, _, f in iter_frames(video_path) if n in wanted)
    poses = pose_fn(stream, [times[i] for i in keep], [homs[i] for i in keep])
    if len(poses) < 5:
        raise ValueError("Couldn't see the climber in this clip. Film from behind with your whole body in view.")
    contacts = find_contacts(poses, holds, ppc)
    if has_finish:
        ids = route_from_contacts(holds, contacts)
        edits = [dict(c, included=c["included"] and c["id"] in ids) for c in route["candidates"]]
        route = reanalyze(bg, edits, wall_angle, climber_height_cm, ape_index_cm, route_height_m)
        holds, ppc = route["holds"], route["px_per_cm"]
        contacts = find_contacts(poses, holds, ppc)
    moves = route["moves"]
    verdict = judge(poses, contacts, holds, moves, wall_angle)
    away = off_route(poses, holds, ppc)
    verdict["off_route"] = away
    if away:
        verdict["all_findings"] = [f for f in verdict["all_findings"] if f["key"] != "crux"]
        verdict["key_mistake"] = asdict(Finding(
            "off_route", "This doesn't look like the route you tapped",
            f"Your hands held on {away['hand_holds']} times, but only {away['on_route']} of those were on "
            "the holds you marked, so it can't tell how the climb went. Tap the start hold of the route "
            "you climbed, plus a hold or two of its color, and check again.",
            "", 1.0, None))
        for m in verdict["per_move"]:
            if m["status"] in ("came off", "not reached"):
                m["status"] = "off route"
    t = (verdict["key_mistake"] or {}).get("t")
    shown = min(poses, key=lambda f: abs(f.t - t)) if t is not None else None
    return {"route": route, "contacts": contacts, "verdict": verdict,
            "frames_with_pose": len(poses), "frames": len(times),
            "frames_skipped": len(times) - len(keep),
            "camera_moved": any(isinstance(H, np.ndarray) for H in homs),
            "image": draw_overlay(route["image"], shown, contacts, holds),
            "background": bg}
