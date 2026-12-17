"""Fine-tune YOLOv8n-seg and measure mask precision/recall on ClimbInst test photos."""

import argparse
import os
from pathlib import Path

import cv2
import numpy as np

from detector import detect_masks


def mask_iou(left, right):
    lx, ly, lw, lh = cv2.boundingRect(left)
    rx, ry, rw, rh = cv2.boundingRect(right)
    if lx + lw <= rx or rx + rw <= lx or ly + lh <= ry or ry + rh <= ly:
        return 0.0
    x, y = min(lx, rx), min(ly, ry)
    width, height = max(lx + lw, rx + rw) - x, max(ly + lh, ry + rh) - y
    origin = np.array([x, y], dtype=np.int32)
    a, b = np.zeros((2, height, width), dtype=np.uint8)
    cv2.drawContours(a, [left - origin], -1, 1, cv2.FILLED)
    cv2.drawContours(b, [right - origin], -1, 1, cv2.FILLED)
    return np.count_nonzero(a & b) / np.count_nonzero(a | b)


def evaluate(root, weights):
    os.environ["CLIMB_DETECTOR_WEIGHTS"] = str(weights.resolve())
    if not weights.is_file():
        raise FileNotFoundError(weights)
    counts = np.zeros(3, dtype=int)
    images = 0
    for path in sorted((root / "images/test").iterdir()):
        image = cv2.imread(str(path))
        if image is None:
            raise ValueError(f"Unreadable test image {path}")
        height, width = image.shape[:2]
        scale = min(1.0, 1400 / max(height, width))
        image = cv2.resize(image, (max(1, round(width * scale)), max(1, round(height * scale))),
                           interpolation=cv2.INTER_AREA)
        height, width = image.shape[:2]
        labels = (root / "labels/test" / f"{path.stem}.txt").read_text().splitlines()
        truth = [np.rint(np.array(row.split()[1:], dtype=float).reshape(-1, 1, 2)
                         * [width, height]).astype(np.int32) for row in labels]
        predictions = detect_masks(image)
        # Model predictions are ordered by confidence. Consume each target at most once.
        unmatched = set(range(len(truth)))
        for prediction in predictions:
            best = max(((mask_iou(prediction, truth[i]), i) for i in unmatched),
                       default=(0.0, -1))
            if best[0] >= 0.5:
                unmatched.remove(best[1])
        tp = len(truth) - len(unmatched)
        counts += (tp, len(predictions) - tp, len(unmatched))
        images += 1
    tp, fp, fn = counts
    if not images or not tp + fn:
        raise ValueError("Test set needs images with labels")
    precision = tp / (tp + fp) if tp + fp else 0.0
    print(f"{images} images, TP={tp}, FP={fp}, FN={fn}, "
          f"mask precision={precision:.3%}, recall={tp / (tp + fn):.3%}", flush=True)


def main():
    parser = argparse.ArgumentParser(description=__doc__)
    parser.add_argument("--data", type=Path, default=Path("datasets/climbinst"))
    parser.add_argument("--evaluate", type=Path, help="Evaluate an existing local checkpoint")
    parser.add_argument("--epochs", type=int, default=10)
    parser.add_argument("--imgsz", type=int, default=640)
    parser.add_argument("--batch", type=int, default=4)
    parser.add_argument("--device", default="0")
    args = parser.parse_args()
    if args.evaluate:
        weights = args.evaluate
    else:
        from ultralytics import YOLO

        model = YOLO("yolov8n-seg.pt")
        model.train(
            data=str((args.data / "data.yaml").resolve()), epochs=args.epochs,
            imgsz=args.imgsz, batch=args.batch, device=args.device, seed=42,
            project=str(Path("runs").resolve()), name="climb-yolov8n-seg",
            workers=0, plots=False, mask_ratio=4,
        )
        weights = Path(model.trainer.best)
        print(f"Best checkpoint: {weights}", flush=True)
    evaluate(args.data, weights)


if __name__ == "__main__":
    main()
