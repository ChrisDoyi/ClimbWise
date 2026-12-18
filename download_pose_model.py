"""Download the MediaPipe pose model used by the attempt check (models/pose_landmarker_full.task)."""
from attempt import ensure_pose_model

if __name__ == "__main__":
    print("Pose model ready:", ensure_pose_model())
