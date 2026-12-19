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
2. ~~Foothold role inference~~ DONE by Claude (2026-12-17, `infer_footholds` in analyze.py). Skip this one;
   use the route test set (task 1) to report foot vs hand precision instead.
3. **HTTPS dev server.** iPhone Safari blocks the tilt sensor ("Measure with phone") on plain http. Add an
   optional `--https` run path (e.g. a script using mkcert or a self-signed cert) and document it in README.
4. Keep `python -m pytest -q` green and add tests for each task. Log what you did in HANDOFF.md.

## TASK QUEUE (live, 2026-12-17) — Codex: start here on every check-in

This replaces the Round 2 list above. Chris wants Codex busy at all times, so Claude keeps this queue several tasks deep.

**How to use it on each check-in**
1. `git pull --rebase origin master`. Read the newest HANDOFF.md entries.
2. If a task below is marked `[~] Codex`, keep working on it. Otherwise take the first `[ ]` task:
   change it to `[~] Codex`, commit "Claim Qn", and push right away so Claude doesn't take it too.
3. Work on master in small commits. Run `python -m pytest -q` before every push. Always `git pull --rebase` before you push.
4. When it's done: mark it `[x]`, add a HANDOFF.md entry (what changed, how you tested it, what's left), and push.
5. If every task is `[x]` or `[~]`, write "Queue empty" in NOTES_FOR_CLAUDE.md, then start on the Backlog below.
6. Don't edit analyze.py's grade/moves/pull-direction code, scale.py or eval/eval_moonboard.py (Claude owns them).
   If you need a change there, ask in NOTES_FOR_CLAUDE.md.

Goal: the app should be **consistent and resume-ready**, not perfect. Direction (Chris, 2026-12-18): a **video attempt coach**. The climber
marks the route (taps), the app measures the attempt and tracks progress. Photo beta is a rough first look, not the main feature. Prefer reliability, tests and docs over new features.

- [x] **Q1. GitHub Actions CI.** Add `.github/workflows/tests.yml`: Ubuntu, Python 3.11, install requirements.txt + requirements-dev.txt,
      run `pytest -q` on push and PR. Tests must pass without models/holds.pt (skip detector-only tests if the weights are missing).
      Add a tests badge to the top of README.md. Done when the workflow is green on GitHub.
- [x] **Q2. Same-color route separation.** On painted walls, two routes of the same color get merged (see TESTING.md, painted red).
      In detector.py `select_route`, after matching color, keep only holds linked to the tapped hold by a chain of gaps
      no bigger than ~3x the median hold size (connected components). Add a synthetic test with two same-color routes
      far apart: tapping one route must return only its holds. Report before/after counts on the painted-wall photo in TESTING.md.
- [x] **Q3. Missing-weights mode, clearly shown.** If models/holds.pt is missing, fall back to color mode (already does), and add
      `"detector": "yolo" | "color"` to the /api/analyze JSON. Show a small badge in the UI ("AI hold detector" / "Color mode").
      Add tests for both paths (monkeypatch the weights path).
- [x] **Q4. HTTPS dev server.** iPhone Safari only allows the tilt sensor ("Measure with phone") over https. Add `run_https.sh`
      (self-signed cert via openssl, or mkcert if installed) that starts uvicorn with --ssl-keyfile/--ssl-certfile on 0.0.0.0:8443.
      Document it in README ("Use on your phone"), including how to accept the certificate on iPhone.
- [x] **Q5. Large-photo speed.** Phone photos are 12+ MP. Downscale to a max side of 1600 px before detection and scale results
      back to the original coordinates. Add timing (ms) to the JSON as `timing_ms`. Add a test that a 4000x3000 image
      gives the same route and grade as its 1600 px version. Record typical times in TESTING.md.
- [~] Claude **Q12. Fix pull arrows by hand (DO THIS NEXT, Chris hit it).** Backend is done by Claude: each candidate in /api/analyze has
      `pull_override` (null), and /api/reanalyze accepts `pull_override` per hold: one of down, up, left, right, down-left, down-right,
      up-left, up-right; the hold then gets that arrow and label "pull <dir> (your setting)". UI: in the Holds table add a direction
      dropdown per hold ("guess" by default) that sets edits[i].pull_override and enables Recalculate. Label arrows/hold types "guess".
      Done when changing a dropdown + Recalculate redraws that arrow (check in a browser) and a test covers the JSON round trip.
- [~] Claude **Q13. Attempt history + progress (new direction, 2026-12-18).** The app is now a video attempt coach: the climber taps the
      route, the app measures the attempt. /api/attempt returns `verdict.per_move` (move, hold, status, seconds, foot_replacements,
      hips_outside_frac) and /api/compare compares two verdicts. Add a "My attempts" panel (localStorage, no server change): save each
      attempt (date, problem name typed by the user, thumbnail of `annotated`, verdict). Group by problem; show a small progress list
      per problem (reached, climbing time, foot re-placements per attempt, "Sent" when topped) and let the user pick any two attempts
      to compare via /api/compare (the card already has a "compare with previous" button: replace it). Done when two saved attempts
      of one problem can be compared from the panel after a page reload (check in a browser).
- [ ] **Q15. Attempt timeline UI.** In the "Check my attempt" card, show the uploaded video (`<video controls>` from an object URL) above
      the results, and under it a timeline bar with one colored tick per contact (`contacts` in the JSON: limb, hold, t0, t1).
      Tapping the key mistake's time or a row of the hand-sequence table seeks the video there. UI only, vanilla JS.
- [ ] **Q14. Attempt eval set.** Claude added video attempt checks (`attempt.py`, `/api/attempt`). Create `eval/attempts/README.md` and
      `eval/eval_attempts.py`: each folder `eval/attempts/<name>/` has `clip.mp4` (gitignored if over 20 MB) and `attempt.json`
      {tap:[x,y] in 0..1 on the first frame, wall_angle, topped: bool, hand_sequence: [hold ids in order], notes}. The script runs
      `attempt.check_attempt` and reports topped accuracy and hand-sequence match (edit distance) per clip, and saves the overlay.
      Test it with a fake pose function like tests/test_attempt.py. Done when `python eval/eval_attempts.py` runs on an empty and a one-clip folder.
- [ ] **Q6. Save / share result.** Add a "Save image" button (downloads the annotated JPEG) and "Copy summary" (grade, holds, moves
      as plain text) to static/index.html. Mobile-first, vanilla JS. No server change needed.
- [ ] **Q7. Route test set + evaluator** (was Round 2 task 1): `eval/routes/<name>/photo.jpg + route.json`
      {tap:[x,y] in 0..1, wall_angle, style, true_grade, optional true_holds}. `eval/eval_routes.py` reports hold recall/precision,
      grade error by style, foot vs hand precision, and saves annotated outputs. Add eval/routes/README.md so Chris can add gym photos.
- [ ] **Q8. Dockerfile.** One-command run: `docker build -t climb . && docker run -p 8000:8000 climb`. Slim Python 3.11 image,
      opencv-python-headless, no model weights baked in (mount models/ as a volume). Document it in README.
- [ ] **Q9. Lint.** Add ruff config in pyproject.toml (line length 110), fix warnings in server.py, detector.py, static-serving code
      and tests, and add a ruff step to the CI workflow.

- [ ] **Q10. Spoiler-free mode.** Many climbers want to solve the beta themselves. Add a toggle (default off) in static/index.html:
      when on, show holds and grade only, and reveal moves one at a time with a "Hint" button. UI only. Remember the setting in localStorage.
- [ ] **Q11. Technique library.** Every technique word in the moves table (flag, drop knee, high step, deadpoint / dyno, cross-through,
      match, static, weight shift, toe hook) becomes tappable and opens a short popup: a 2-line explanation and one drill to practise it.
      Put the text in static/techniques.json so it's easy to edit. Write it in your own words.

- [ ] **Q16. Pose model download + Docker deps.** Add `download_pose_model.py` (calls `attempt.ensure_pose_model()`), mention it in README
      "Run it", and in the Dockerfile (Q8) install `libegl1 libgles2 libgl1` so MediaPipe loads. Add a test that `ensure_pose_model` doesn't
      download when the file exists (monkeypatch urlretrieve).

**Backlog (when the queue is empty, take these in order and add them to the queue first):**
error page / friendly messages for every 4xx in the UI; an "About / how it works" panel in the UI; a sample-photo button that loads
samples/ so a recruiter can try the app without a climbing photo;
video "attempt check" (MediaPipe Pose on an uploaded clip: which holds each hand/foot used vs the suggested sequence; Claude will spec this); screenshot refresh in docs/ after UI changes.
