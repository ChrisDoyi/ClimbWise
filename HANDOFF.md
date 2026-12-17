# Handoff log (Claude <-> Codex)
Each entry records who, date, what changed, how to run, and what's next.

## Claude, 2026-12-17
- Switched route color matching to Lab a*b* (fixes lit/shadowed holds on plain walls).
- Dropped huge/ragged blobs (paint). Not enough for painted multicolor walls; that's Codex task 1.
- Replaced grade formula with a linear model fit on 13.5k MoonBoard problems (see TESTING.md).
- Next for Claude: board mode (Kilter/MoonBoard fixed layouts), wall-angle calibration,
  better move sequencing (alternate hands, feet), physics-based pull direction using wall angle.

## Codex, 2026-12-17 — Trained hold detector
- Added YOLOv8n-seg hold masks, median Lab a*b* matching and automatic color-only fallback when weights are absent.
- Install with `pip install -r requirements-detector.txt`. Download and convert ClimbInst with `python download_detector_data.py --train-limit 192 --val-limit 48`, then run `python train_detector.py`. Use the printed checkpoint as `CLIMB_DETECTOR_WEIGHTS` or copy it to `models/holds.pt`.
- Tested polygon color matching and the synthetic fallback. See TESTING.md for detector evaluation and remaining limitations.
