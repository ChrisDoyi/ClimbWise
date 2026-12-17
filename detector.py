"""Optional YOLOv8 instance segmentation for climbing holds."""

from functools import lru_cache
import os
from pathlib import Path
from threading import Lock

import cv2
import numpy as np


DEFAULT_WEIGHTS = Path(__file__).with_name("models") / "holds.pt"
IMAGE_SIZE = 960
CONFIDENCE = 0.25
MAX_HOLDS = 500
_predict_lock = Lock()


@lru_cache(maxsize=1)
def _load_model(weights: Path):
    # Use a local checkpoint produced by training or obtained from a trusted source.
    from ultralytics import YOLO

    return YOLO(str(weights), task="segment")


def detect_masks(image: np.ndarray) -> list[np.ndarray] | None:
    """Return instance outlines in image pixels, or None if weights are absent."""
    weights = Path(os.environ.get("CLIMB_DETECTOR_WEIGHTS", str(DEFAULT_WEIGHTS)))
    if not weights.is_file():
        return None

    # Ultralytics caches a mutable predictor on the model.
    with _predict_lock:
        result = _load_model(weights.resolve()).predict(
            image, imgsz=IMAGE_SIZE, conf=CONFIDENCE, max_det=MAX_HOLDS, verbose=False,
        )[0]
    if result.masks is None:
        return []
    height, width = image.shape[:2]
    outlines = []
    for polygon in result.masks.xy:
        if len(polygon) < 3:
            continue
        points = np.rint(polygon).astype(np.int32)
        points[:, 0] = points[:, 0].clip(0, width - 1)
        points[:, 1] = points[:, 1].clip(0, height - 1)
        contour = points.reshape(-1, 1, 2)
        if cv2.contourArea(contour) > 0:
            outlines.append(contour)
    return outlines


def select_route(image: np.ndarray, contours: list[np.ndarray],
                 tap: tuple[int, int], tolerance: float) -> list[np.ndarray]:
    """Select the tapped hold’s connected group of color-matched instances."""
    point = (float(tap[0]), float(tap[1]))
    containing = [i for i, contour in enumerate(contours)
                  if cv2.pointPolygonTest(contour, point, False) >= 0]
    if not containing:
        return []
    seed = min(containing, key=lambda i: cv2.contourArea(contours[i]))
    lab = cv2.cvtColor(image, cv2.COLOR_BGR2LAB)
    medians = []
    for contour in contours:
        x, y, width, height = cv2.boundingRect(contour)
        mask = np.zeros((height, width), np.uint8)
        local = contour - np.array([x, y], dtype=np.int32)
        cv2.drawContours(mask, [local], -1, 1, cv2.FILLED)
        colors = lab[y:y + height, x:x + width][mask != 0]
        medians.append(np.median(colors, axis=0))

    from analyze import color_matches  # shared with the color-only path

    colors = np.asarray(medians, dtype=np.float32)
    L, A, B = colors[:, 0], colors[:, 1] - 128, colors[:, 2] - 128
    matches = color_matches(L, A, B, L[seed], A[seed], B[seed], tolerance)
    matches[seed] = True
    matched_indices = np.flatnonzero(matches)
    matched_contours = [contours[index] for index in matched_indices]
    boxes = np.array([cv2.boundingRect(contour) for contour in matched_contours])
    corners = boxes[:, :2]
    opposite_corners = corners + boxes[:, 2:] - 1
    hold_sizes = [np.sqrt(cv2.contourArea(contour)) for contour in matched_contours]
    max_gap = 10 * np.median(hold_sizes)

    # Follow chains of nearby boxes from the tapped hold. Opposing box edges
    # approximate the gap without comparing every pair of polygon vertices.
    start = int(np.searchsorted(matched_indices, seed))
    connected = np.zeros(len(matched_contours), dtype=bool)
    connected[start] = True
    frontier = [start]
    while frontier:
        current = frontier.pop()
        gaps = np.maximum(corners - opposite_corners[current], corners[current] - opposite_corners)
        gaps = np.maximum(gaps, 0)
        neighbors = (np.hypot(gaps[:, 0], gaps[:, 1]) <= max_gap) & ~connected
        connected |= neighbors
        frontier.extend(np.flatnonzero(neighbors))

    return [contour for contour, reached in zip(matched_contours, connected) if reached]
