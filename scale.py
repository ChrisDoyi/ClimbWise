"""Estimate photo scale (pixels per cm) from the wall's bolt-hole (T-nut) grid.

Gym and board walls are drilled with a regular grid of T-nuts. In photos they show up
as many small, dark, round dots of almost the same size. The typical spacing between
neighbouring T-nuts is ~20 cm (8 in), common on commercial panels and home walls;
some walls use 15-25 cm, so this is an estimate, reported with a confidence.
This replaces asking the user for the route height.
"""
from __future__ import annotations

import cv2
import numpy as np

TNUT_SPACING_CM = 20.0


def find_tnuts(img_bgr: np.ndarray) -> np.ndarray:
    """Centres (N, 2) of small dark round dots that look like T-nut holes."""
    h, w = img_bgr.shape[:2]
    gray = cv2.cvtColor(img_bgr, cv2.COLOR_BGR2GRAY)
    params = cv2.SimpleBlobDetector_Params()
    params.filterByColor, params.blobColor = True, 0          # dark blobs
    side = max(h, w)
    params.filterByArea = True
    params.minArea = max(4.0, (side * 0.0025) ** 2)
    params.maxArea = (side * 0.02) ** 2
    params.filterByCircularity, params.minCircularity = True, 0.6
    params.filterByConvexity, params.minConvexity = True, 0.8
    params.filterByInertia, params.minInertiaRatio = True, 0.4
    params.minThreshold, params.maxThreshold, params.thresholdStep = 10, 200, 10
    keypoints = cv2.SimpleBlobDetector_create(params).detect(gray)
    if not keypoints:
        return np.zeros((0, 2)), np.zeros(0)
    pts = np.array([k.pt for k in keypoints])
    sizes = np.array([k.size for k in keypoints])
    # T-nuts are all the same size; drop outliers (bolt heads on holds, screws, specks).
    med = np.median(sizes)
    keep = (sizes > 0.6 * med) & (sizes < 1.6 * med)
    return pts[keep], sizes[keep]


def estimate_px_per_cm(img_bgr: np.ndarray, min_holes: int = 25) -> dict | None:
    """{'px_per_cm', 'spacing_px', 'holes', 'confidence'} or None if no clear grid."""
    pts, _ = find_tnuts(img_bgr)
    if len(pts) < min_holes:
        return None
    d = np.sqrt(((pts[:, None, :] - pts[None, :, :]) ** 2).sum(-1))
    np.fill_diagonal(d, np.inf)
    nn = d.min(axis=1)
    med = float(np.median(nn))
    # A real grid has very regular nearest-neighbour spacing.
    spread = float(np.subtract(*np.percentile(nn, [75, 25])) / med)
    regular = (np.abs(nn - med) < 0.25 * med).mean()
    if regular < 0.5:
        return None
    confidence = "high" if regular > 0.7 and len(pts) > 60 else "medium"
    return {"px_per_cm": med / TNUT_SPACING_CM, "spacing_px": round(med, 1),
            "holes": int(len(pts)), "regularity": round(float(regular), 2),
            "spread": round(spread, 2), "confidence": confidence}
