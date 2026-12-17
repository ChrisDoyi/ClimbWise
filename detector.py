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
    """Compare median Lab color inside each instance mask to the tapped instance."""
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

    colors = np.asarray(medians)
    lightness = colors[:, 0]
    ab = colors[:, 1:] - 128
    chroma = np.linalg.norm(ab, axis=1)
    distance = np.linalg.norm(ab - ab[seed], axis=1)
    if chroma[seed] < 12:
        matches = (chroma < 12) & (np.abs(lightness - lightness[seed]) < 30 * tolerance)
    else:
        matches = distance < max(10.0, 0.45 * chroma[seed]) * tolerance
    matches[seed] = True
    return [contour for contour, match in zip(contours, matches) if match]
