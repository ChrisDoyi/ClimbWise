"""Draws a synthetic gym wall with one green route plus distractor holds, for testing."""
import cv2, numpy as np
rng = np.random.default_rng(3)
img = np.full((1200, 900, 3), (200, 215, 225), np.uint8)
img = (img + rng.normal(0, 6, img.shape)).clip(0, 255).astype(np.uint8)
green = (60, 170, 40)
route = [((450, 1080), (40, 28), 0), ((380, 900), (45, 14), 5), ((520, 760), (16, 42), 0),
         ((400, 580), (60, 50), 0), ((560, 420), (40, 12), -10), ((450, 220), (55, 40), 0),
         ((300, 1130), (18, 12), 0)]
for (c, ax, ang) in route:
    cv2.ellipse(img, c, ax, ang, 0, 360, green, -1)
for _ in range(25):
    c = tuple(int(v) for v in rng.integers([50, 50], [850, 1150]))
    col = tuple(int(v) for v in rng.choice([(40, 40, 200), (200, 80, 30), (30, 200, 230), (180, 60, 160)]))
    cv2.ellipse(img, c, (int(rng.integers(12, 40)), int(rng.integers(10, 35))), int(rng.integers(0, 180)), 0, 360, col, -1)
cv2.imwrite("samples/synthetic_wall.jpg", img)
