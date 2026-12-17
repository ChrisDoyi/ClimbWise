# Climb Analyzer (prototype)

Take a photo of a gym climb, tap one hold on the route, and get:
- every hold of that color outlined and numbered bottom to top
- a **pull-direction arrow** on each hold, with a guessed hold type
- a **body-position hint** for each move
- a rough **V-grade range**

## Run it
```
pip install -r requirements.txt
uvicorn server:app --host 0.0.0.0 --port 8000
```
Open http://localhost:8000, or http://<your-computer-ip>:8000 on your phone on the same Wi-Fi.
`python make_sample.py` draws a synthetic test wall in `samples/`.

After analysis, tap an outlined hold to toggle its route membership. Long-press
it to mark it as a start, finish or foot, then tap **Recalculate route** to
refresh the arrows, move hints and grade.

### Enable the trained detector

Install `requirements-detector.txt` and put a trusted YOLOv8 climbing-hold
segmentation checkpoint at `models/holds.pt` or set `CLIMB_DETECTOR_WEIGHTS`
to its local path. The standard install uses color segmentation when the
checkpoint is absent.

To reproduce the ClimbInst run, see the commands and dataset terms in
[`TESTING.md`](TESTING.md#3-yolov8n-seg-hold-detection).

## How it works (analyze.py)
1. **Hold detection**: YOLOv8 segments individual holds. The app compares each mask's median Lab color to the tapped hold. When weights are absent, it filters matching pixels and finds blobs. Both paths use brightness to distinguish neutral colors.
2. **Hold type**: from size, elongation and solidity (jug, crimp/edge, sloper/volume, pinch/pocket, rail).
3. **Pull direction**: elongated holds are pulled perpendicular to their long axis, pointing down and toward the route's center line (so vertical edges become sidepulls). Round holds are pulled straight down. Wall angle adds overhang/slab advice.
4. **Moves**: holds sorted bottom to top; distance as a share of your wingspan drives the hints (static, big reach, dynamic, flag, drop knee).
5. **Grade**: linear model on hold difficulty, average and longest reach, and number of holds, fit on 13.5k real MoonBoard problems (MAE 0.86 grades, see TESTING.md). The wall-angle adjustment is still a guess.

## Known limits
- Color segmentation struggles with chalky holds, bad lighting, holds touching same-color volumes, and tape-marked routes.
- A 2D photo can't see which side of a hold is incut, so arrows are a best guess.
- Moves treat holds as one hand-to-hand chain; real beta alternates hands and uses feet.
- Painted multicolor walls break color-only detection (needs a trained detector).

## Next steps
1. Collect your own photos + gym grades to calibrate the grade score.
2. Board mode: Kilter/MoonBoard/Tension have fixed hold layouts and large graded datasets, so grading there can be a real trained model.
3. Body positioning v2: stick-figure climber with your limb lengths, search hand/foot sequences, score by reach and center of mass over feet.

See `TESTING.md` for real-world results and `CODEX_PROMPT.md` / `HANDOFF.md` for splitting work with Codex.
