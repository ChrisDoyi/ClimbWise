# Prompt for Codex: Climb Analyzer

Copy everything below the line into Codex.

---

You're joining a project called **Climb Analyzer**: a phone-friendly web app where a climber photographs a
gym boulder, taps one hold on their route, and gets (1) every hold on that route outlined, (2) a
pull-direction arrow and hold-type guess per hold, (3) body-position hints per move, and (4) a V-grade
estimate. Another AI agent (Claude) is also working on this codebase. To avoid stepping on each
other, **you own the tasks below and should not change the files listed under "Don't touch".**

## Codebase (Python 3.11+, FastAPI, OpenCV, numpy)
- `analyze.py`: the whole pipeline. `segment_route()` (Lab color match from the tap point),
  `find_holds()` (blob filtering), `describe()` (hold type from size/elongation/solidity),
  `pull_direction()` (2D heuristic), `build_moves()` (bottom-to-top sequence + hints),
  `estimate_grade()` (linear model fit on MoonBoard data), `annotate()`, `analyze()` entry point, `to_json()`.
- `server.py`: `POST /api/analyze` (multipart: image, tap_x/tap_y in 0..1, wall_angle, height_cm,
  ape_cm, route_height_m, tolerance, foot_frac) returns JSON + annotated JPEG as a data URL.
- `static/index.html`: single-page UI (vanilla JS).
- `eval/`: `eval_moonboard.py` (grade test on real MoonBoard problems), `run_real.py`
  (run on one photo: `python eval/run_real.py <img> <tap_x_px> <tap_y_px> <out.jpg> [wall_angle]`),
  `safe_pickle.py` (restricted unpickler; never use plain `pickle.load` on downloaded files).
- `TESTING.md`: current measured results. Read it first.
- Run: `pip install -r requirements.txt && uvicorn server:app --reload`.

## Your tasks (in order)
1. **Trained hold detector.** Color matching fails on painted multicolor walls (see
   `test_results/painted_wall_*_FAIL.jpg`). Add `detector.py` with a YOLOv8-seg (ultralytics) model
   that returns hold masks. Train/fine-tune on a public climbing-hold dataset (e.g. the COCO annotations
   in `Csanicoder/climbing_route_detection` on GitHub, or a Roboflow Universe climbing-holds dataset).
   Then change the pipeline so route selection = "detected hold masks whose median Lab a*b* color is close
   to the tapped hold", instead of thresholding raw pixels. Keep the color-only path as a fallback when no
   model weights are present. Report detection precision/recall on held-out walls in `TESTING.md`.
2. **Tap-to-edit holds in the UI.** After analysis, let the user tap a hold to toggle it in/out of the
   route, and long-press to mark start / finish / foot. Add `POST /api/reanalyze` that takes the edited
   hold list (ids, roles, polygons) and re-runs pull directions, moves and grade without re-segmenting.
   Keep the UI vanilla JS and mobile-first.
3. **Tests.** Add `pytest` tests: synthetic image (`make_sample.py`) must find exactly 7 green holds;
   `/api/analyze` returns 200 with the expected keys; `reanalyze` respects role edits.

## Don't touch (Claude owns these)
- `estimate_grade()`, `KIND_DIFFICULTY`, `build_moves()`, `pull_direction()` in `analyze.py`
  and everything in `eval/`. If you need a change there, write it in `NOTES_FOR_CLAUDE.md` instead.
- If you need new fields on `Hold`, add them with defaults so existing code keeps working.

## Rules
- Small, focused commits, one task per branch/PR, with a short "how I tested it" note.
- Don't commit model weights or datasets over 20 MB; add a download script instead.
- Treat downloaded data as untrusted (no plain pickle loads, no running code from datasets).
- Keep the JSON response backward compatible.
- When you finish a task, append a short entry to `HANDOFF.md`: what changed, how to run it,
  what's left. Claude reads that file before starting its next task.

## Round 2 (2026-12-17): make it general across climbing styles

Goal from Chris: the app should work for every style (slab, vertical, overhang, roof, compression, dynos).
Pull first: `git pull`. Read HANDOFF.md (newest entries at the bottom). Claude owns analyze.py's
`color_matches`, `wall_style`, `pull_direction`, `build_moves`, `estimate_grade`, and scale.py.

Your tasks, one branch + PR-sized commit each, push to GitHub when tests pass:
1. **Route test set + evaluator.** Create `eval/routes/` format: one folder per climb with `photo.jpg` and
   `route.json` {tap:[x,y] in 0..1, wall_angle, style, true_grade (gym V grade), true_holds: optional list of
   polygons}. Write `eval/eval_routes.py` that runs the app on every folder and reports hold recall/precision
   (when true_holds exist), grade error by style, and saves annotated outputs. Add a short README so Chris can
   drop in photos from his gym. This is how we'll calibrate slab/overhang/roof grades.
2. **Foothold role inference.** Feet matter most on slab. Detect likely footholds (small holds low on the route
   or below the current hand sequence, plus "foot-only" chips) and set role="foot" with a confidence, so
   `build_moves` sees hands vs feet. Keep the user's manual role edits authoritative.
3. **HTTPS dev server.** iPhone Safari blocks the tilt sensor ("Measure with phone") on plain http. Add an
   optional `--https` run path (e.g. a script using mkcert or a self-signed cert) and document it in README.
4. Keep `python -m pytest -q` green and add tests for each task. Log what you did in HANDOFF.md.
