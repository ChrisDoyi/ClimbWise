"""Run MediaPipe pose on The Way Up clips at ~8 fps and cache keypoints next to each clip.

Usage: python eval/cache_twu_pose.py <folder> [part nparts]   (split across processes with part/nparts)
Set POSE_SIDE=480 to run pose on frames shrunk like the app does (attempt.SMALL_SIDE).
"""
import sys, glob, os, numpy as np, cv2
sys.path.insert(0, os.path.join(os.path.dirname(os.path.abspath(__file__)), ".."))
import mediapipe as mp
from mediapipe.tasks.python import BaseOptions, vision
import attempt
STEP = 3   # 25 fps / 3 = 8.3 fps
SIDE = int(os.environ.get("POSE_SIDE", "0"))
clips = sorted(c for c in glob.glob(os.path.join(sys.argv[1], "p*", "*.mp4")) if not c.endswith("_large.mp4"))
part, nparts = (int(sys.argv[2]), int(sys.argv[3])) if len(sys.argv) > 3 else (0, 1)
for path in clips[part::nparts]:
    out = path.replace(".mp4", "_pose.npz")
    if os.path.exists(out):
        continue
    opts = vision.PoseLandmarkerOptions(base_options=BaseOptions(model_asset_path=str(attempt.ensure_pose_model())),
                                        running_mode=vision.RunningMode.VIDEO, num_poses=1,
                                        min_pose_detection_confidence=0.4, min_tracking_confidence=0.4)
    cap = cv2.VideoCapture(path); i = 0; idx, kps = [], []
    with vision.PoseLandmarker.create_from_options(opts) as lm:
        while cap.grab():
            if i % STEP == 0:
                ok, f = cap.retrieve()
                if ok:
                    h, w = f.shape[:2]
                    if SIDE:
                        f = attempt.working_image(f, SIDE)
                    res = lm.detect_for_video(mp.Image(image_format=mp.ImageFormat.SRGB, data=cv2.cvtColor(f, cv2.COLOR_BGR2RGB)), int(i * 40))
                    if res.pose_landmarks:
                        kps.append([[p.x * w, p.y * h, p.visibility] for p in res.pose_landmarks[0]]); idx.append(i)
            i += 1
    np.savez(out, frame=np.array(idx), kp=np.array(kps, np.float32), n=i)
    print("done", path, len(idx), "/", i // STEP, flush=True)
