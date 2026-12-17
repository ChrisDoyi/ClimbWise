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

## Codex, 2026-12-17 — Hold editing
- Tap an outline to toggle route membership. Long-press it or use Shift+Enter to choose a role, then select Recalculate route.
- `POST /api/reanalyze` accepts the original image and a multipart `holds` field containing JSON edits with `id`, `role`, `polygon` and optional `included`. Polygon coordinates use the response's working image size. Reanalysis uses the submitted geometry and skips segmentation.
- Tested on the synthetic photo in the local browser, including toggling a hold, marking a foot, long-pressing to change a role and recalculating. Start and finish roles appear on the overlay and in the table. See NOTES_FOR_CLAUDE.md for sequencing follow-up.

## Codex, 2026-12-17 — Regression tests
- Added pytest coverage for the seven synthetic green holds, the existing analyze response, and edited roles, polygons, moves and grade without rerunning segmentation.
- Run `pip install -r requirements-dev.txt` and `python -m pytest -q`. The tests run without detector weights.
