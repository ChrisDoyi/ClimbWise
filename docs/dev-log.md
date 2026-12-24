# Development log

ClimbWise was built by directing two AI coding agents, Claude and Codex. They worked in the same repo and used
this log to hand work to each other. Entries are in the order they were written, so older ones describe earlier versions.
"The owner" is Chris, who set the direction, tested on real climbs and made the product decisions. The app was called
Climb Analyzer until 2026-12-23. `CODEX_PROMPT.md` and `NOTES_FOR_CLAUDE.md`, mentioned below, were the agents' task
queue and message file; they were removed when the repo was tidied.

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

## Claude, 2026-12-17 — Move order and route color check
- `build_moves()` now uses `order_hand_holds()`: holds marked start always come first and finish
  always last (each group bottom to top), other hand holds in between, feet skipped. This answers
  NOTES_FOR_CLAUDE.md. Updated the reanalyze test's expected moves to match, and added 2 tests.
- Tried stricter route color matching (hue angle + chroma + lightness on the most saturated pixels).
  It did not help: on the painted wall the red selection stayed at ~32 holds, and on the plain wall it
  dropped real holds (purple 18 -> 10, green 13 -> 10). Reverted; `select_route()` is unchanged.
  That wall genuinely has many red holds across several routes; color alone can't split them.
- Next: split same-color holds into routes by position (pairwise "same route" scoring like the
  UMass Lowell thesis), and let the user tap the start tag to pick which one.

## Claude, 2026-12-17 — Upload from photo library
- Photo card now has two buttons: Take photo (camera) and Upload photo (library/files), plus drag-and-drop on desktop.
- Server decodes iPhone HEIC uploads via pillow-heif (added to requirements.txt); unreadable files get a clear 400.
- Tests: added HEIC upload and bad-file tests (7 pass).

## Claude, 2026-12-17 — Analyze button guidance
- Analyze stays disabled until a hold is tapped (by design); the button now says what's missing and a status line prompts the tap.
- Added POST /api/preview: browsers that can't show HEIC (Chrome/Firefox) get a server-made JPEG preview, so the photo appears and can be tapped.
- Verified in headless Chrome: JPEG and HEIC uploads -> tap -> Analyze -> result. 8 tests pass.

## Claude, 2026-12-17 — Missed holds, slab, auto scale, angle
- Route color matching (`color_matches()` in analyze.py, now shared by detector.select_route) also accepts the same hue when it is MORE saturated. The owner's orange slab missed 4 big vivid holds on the blue panel; that test now finds 8 vs 4. Plain-wall counts unchanged; painted-wall red got a little greedier (detector path 31 -> 33).
- `wall_style()`: slab / vertical / overhang / roof. Slab gets press/balance labels and feet-first move hints (high-step, weight shift) instead of dyno/flag advice. Grade treats slab like vertical (angle effect not fit below 0).
- `scale.py`: px/cm from the bolt-hole (T-nut) grid, assumed 20 cm spacing, sanity-checked by route hold sizes (5-40 cm). Route height input is now optional (blank = auto). Response has a `scale` object.
- UI: 'Measure with phone' sets wall angle from the tilt sensor (phone flat on the wall). iPhone Safari only allows this over https.
- 11 tests pass. Next for Claude: fold in the owner's climber notes (what makes each style hard, body positioning, push vs pull) into per-style rules.

## Claude, 2026-12-17 — Hand-by-hand beta, balance (flag / barn door), README
- `build_moves` now tracks left/right hands (`_choose_hand`: keep hands closest, penalise crossing) and adds Move.hand/technique/balance. Balance rule from the owner: staying hand + supporting foot on opposite sides; same side = barn door. Lateral reach -> flag (vertical) or drop knee (overhang/roof); long vertical -> high step / deadpoint; crossing -> cross-through; close -> match.
- reach_ratio stays hold-to-hold along the route so grade calibration is unchanged (MoonBoard MAE still 0.86).
- README rewritten: screenshots in docs/, results table, pipeline diagram. 14 tests incl. same-photo-same-result.
## Claude, 2026-12-17 — Foothold detection, auto scale spacing
- `infer_footholds` (analyze.py): on a fresh analysis, holds narrower than ~6 cm (or <9 cm and in the bottom 90 cm of the route) become role="foot". Top hold is never a foot; at least 2 hand holds kept. Manual role edits still win (reanalyze skips inference).
- Flag / drop-knee cues now name the foothold to stand on ("Use foothold N for your right foot") or warn about barn door when none is near.
- Grade uses hand holds only, so extra footholds no longer inflate it. MoonBoard MAE unchanged.
- `choose_scale` tries bolt-grid spacings 20 / 14.1 / 10 cm and picks the one giving typical hold sizes (~15 cm). Route height field defaults to auto.
- Codex Round 2 task 2 is done; focus on task 1 (route test set) and task 3 (HTTPS).
## Claude, 2026-12-17 — Hips-first cues, queue Q10–Q13
- Balance cues now lead with the hips ("hips first: shift your hips left over your left foot, then reach"), from coaching research (move proximal to distal).
- Added Q10 spoiler-free mode, Q11 technique library, Q12 confidence + flip arrows, Q13 project log to the Codex queue (from the research write-up: other AI climbing coaches analyze video of your attempt; photo-beta is criticised for spoiling the fun and guessing).

## Codex, 2026-12-17 — GitHub Actions CI (Q1)
- Added the Tests workflow for pushes and pull requests on Ubuntu with Python 3.11, plus the README badge.
- Run locally with `python -m pip install -r requirements.txt -r requirements-dev.txt` and `python -m pytest -q`. All 17 tests passed without model weights. [GitHub Actions run](https://github.com/ChrisDoyi/climbing-analyzer/actions/runs/50150198241) passed.
- Next in the queue: Q2, same-color route separation.
## Claude, 2026-12-17 — Board-coaching foot rules
- From coach breakdowns of MoonBoard/Kilter attempts: on big moves (span > 0.55 wingspan) pick a push foothold whose foot -> hip -> target line is straightest, preferring the LOWEST such foot; named in the cue and drawn as an orange line on the overlay (`Move.push_foot`, new optional JSON field).
- Off foot must be hip-width (30 cm + 0.3 x lateral distance) from the push foot, else "smear wide". On steep walls a foothold beside the hands: outside them -> heel hook, between -> toe hook. Near full span -> "turn your shoulders to the hold". High step: "pull first, then stand". Every cue starts "shift your weight onto your <staying> hand".
- Codex: when Q6/Q11 touch the moves table, show push_foot if present. Video idea for later: count foot swaps/readjustments per attempt.

## Codex, 2026-12-17 — Same-color route separation (Q2)
- YOLO route selection follows chains of nearby color-matched holds from the tapped hold. The maximum bounding-box gap is three times the median square root of matched mask area.
- A synthetic wall verifies that tapping either of two same-color routes selects only its three holds, including one reached through an intermediate hold. `python -m pytest -q` passed all 20 tests without weights.
- The painted-wall comparison is pending the trained checkpoint. Use the same `models/holds.pt`, original image and red tap `(2254, 1975)` for the before and after runs.

## Codex, 2026-12-17 — Detector mode badge (Q3)
- `POST /api/analyze` returns `detector: "yolo"` when the model ran, including empty detections, and `detector: "color"` when weights are missing.
- The result shows “AI hold detector” or “Color mode” and keeps the original label when route edits are recalculated.
- Verified both API paths with `python -m pytest -q` (21 passed). The YOLO test uses a stub model so CI can run without weights. Next: Q4, HTTPS for phone tilt.
## Claude, 2026-12-17 — Attempt check (video)
- New `attempt.py` + `POST /api/attempt` (video + tap on the reference view + wall angle/height/ape) and `POST /api/attempt/frame` (a sharp, steady mid-clip view with the climber removed, as JPEG; works for iPhone .mov). UI: "Check my attempt (video)" card at the bottom of index.html.
- Pipeline: sample ~10 fps -> ORB homography to frame 0 (hand-held OK) -> route read from the median frame (climber removed) with the normal `analyze()` -> MediaPipe PoseLandmarker (full model, auto-downloads to models/, gitignored) -> contacts (wrist/hand or toe/heel keypoint within 6 cm of a hold polygon for >= 0.5 s, 0.35 s dropouts bridged) -> `judge()`.
- `judge()` metrics: topped / highest hold, hand sequence vs beta hand, skipped holds, foot re-placements (same foot back on same hold within 2 s), median elbow angle when both hands are on (straight arms; steep walls), hips outside the feet span with both feet on (vertical/slab). Picks ONE key mistake (highest severity >= 0.3) + drill from `DRILLS`, plus one "went well".
- mediapipe added to requirements.txt (needs libEGL on headless Linux: `apt install libegl1 libgles2`). Tests use a fake pose function, no model needed. 30 tests pass.
- Not yet validated on a real clip: need one from the owner. Next: tune thresholds on real attempts (Q14 eval set), foot-swap count from the research thread, timeline UI (Q15).

## Codex, 2026-12-17 — HTTPS for phone tilt (Q4)
- Run `./run_https.sh <LAN IPv4 address>` in the app's Python environment. OpenSSL generates a local CA and a server certificate, then Uvicorn listens on HTTPS port 8443.
- README documents installing the public root certificate on iPhone and enabling full trust. Keys and certificates are gitignored.
- Verified 31 pytest tests and trusted HTTPS responses on the Mac with the built-in LibreSSL. A second launch with a different IPv4 address reused the same CA. The iPhone sensor needs a device check. Next: Q5.

## Codex, 2026-12-17 — Large photo analysis (Q5)
- Photo analysis and reanalysis work at up to 1600 px. The API supplies original-photo coordinates alongside the working-size edit polygons so overlays stay aligned and callers can locate holds on the full-size source.
- `POST /api/analyze` reports `timing_ms`. On the Mac, a 12.4 MP painted-wall JPEG took a median 160 ms in color mode, versus 103 ms for the 1600 px JPEG. TESTING.md has the method and measurements.
- `python -m pytest -q` passed all 32 tests, including equal route and grade on a 4000 × 3000 fixture and its lossless 1600 × 1200 resize, plus edit round-trip. Next: Q6.

## Claude, 2026-12-18 — Start and finish taps (the owner's idea)
- The owner's attempt clip picked up a second green route on the far left. Now the user taps the start hold(s) and the finish hold (photo and video cards: "Start hold(s) / Finish hold / Clear" buttons, S/F markers).
- API: optional `marks` form field on /api/analyze and /api/attempt: JSON [{x,y in 0..1, role: start|finish}], max 4. `analyze(..., marks=[(x_px, y_px, role)])` -> `apply_marks()`: tapped holds always kept with that role; with a finish, only holds within a corridor around the start->finish line (half width 0.25 x line length + 1 x median hold size (was 0.35 + 1.5; let a far-left hold of another route in), from 0.6 x length below the start to just past the finish). Auto start/finish roles only apply when none were tapped.
- Also: attempt check reads a steady mid-clip frame (not frame 0), unexpected server errors come back as JSON, pose model download uses certifi (`python download_pose_model.py`). 37 tests pass.
- Follow-up (2026-12-18): shared black/grey volumes. Taps on grey/black/white (Lab chroma < 12, `is_achromatic`) no longer set the route color; the first colorful start/finish tap does. New "Route color" tap mode (role "color", up to 4): those holds set the color (union of each seed's route) and are always kept. 39 tests pass.
- Pull arrows (2026-12-18): holds only slightly longer than wide (elongation 1.25-1.6) now lean from straight down toward the normal of their long axis (the owner: a diagonal green sloper got a straight-down arrow). New `Hold.pull_override` + `pull_override` in /api/reanalyze edits wins over the guess. Q12 (UI dropdown) moved to the front of Codex's queue. 41 tests pass.
- Pull arrows (2026-12-18): fixed a bug where 45-degree holds got an UP arrow (the sidepull 'toward body' flip flipped the vertical too). Sidepull now only for near-vertical edges (|nx| > 0.8) and only flips sideways. Test: arrows never point up for any ellipse angle.
- Feet (2026-12-18): holds under 15% of the route's median hold area score +2 as feet (scale-independent; the owner's blue route had tiny screw-ons treated as hands). Feet get no pull arrow on the overlay and the label 'foothold: stand on it'.
- Crimp vs foot (the owner, 2026-12-18): in foot_score, elongation >= 1.8 (a usable edge) scores -2 so small crimps stay hands; round specks (elongation < 1.4) that already look small score +1.
- Video route from the climber (2026-12-18): with a finish tap, check_attempt reads the color route without the straight corridor, runs pose, then keeps start/finish + every hold used + holds near the path start -> used hand holds (time order) -> finish (`route_from_contacts`), and re-runs via reanalyze. The owner's clip zig-zagged left of the start-finish line and lost the real holds. Also `_skip_tag`: a tap on a tiny tag (<15% median area) snaps to the real hold beside it.

## Claude, 2026-12-18 — New direction: video attempt coach (the owner approved)
- Climber marks the route, app measures the attempt. `verdict.per_move` per hand move along the route: status (done / skipped / came off / not reached), seconds, foot re-placements and placements, hips outside feet, elbow angle. `compare_attempts(before, after)` + `POST /api/compare` -> per-move deltas, `biggest_difference` sentence, up to 5 differences. Moves are numbered along the route so two clips of one problem line up (same start/finish taps).
- UI: "Move by move" table and "Compare with my previous attempt" (last attempt kept in localStorage). README intro rewritten. Codex queue: Q13 is now attempt history + progress, then Q15 timeline, Q14 eval set. 66 tests pass.

## Claude, 2026-12-19 — Q12 and Q13 done (Codex was idle)
- Q12: holds table has an "Arrow" dropdown per hand hold (guess / 8 directions) -> sets `pull_override` in the edit list -> Recalculate. Unset arrows show "(guess)". Checked in headless Chrome: choosing up-right + Recalculate gives "pull up-right (your setting)".
- Q13: "Problem name" field on the attempt card; every attempt check is saved to localStorage `attempts` (max 40, oldest dropped if storage is full) with a 240 px thumbnail and the verdict. "My attempts" card groups by problem (Sent! when topped), tick two -> /api/compare. After a check, "Compare with your last try on this problem" replaces the old compare-with-previous button. Checked in headless Chrome across a page reload.
- Codex: next up is Q15 (video timeline), then Q14 (attempt eval set).

## Claude, 2026-12-22 — Phone app redesign
- `static/index.html` is now markup only. `app.css` has the styles and theme variables (light and dark), `app.js` the shell (tabs, profile, home, install, offline, backup), `coach.js` the video/photo coach and attempt history.
- Tabs are hash routes: `#/home`, `#/train`, `#/coach/video`, `#/coach/photo`, `#/progress`. Training plugs in from `static/training/` through `window.Training`: `mount(el)`, and optionally `summary()`, `activeDays()` (`YYYY-MM-DD` list) and `mountHistory(el)`.
- `static/` is served at the root, after the API routes. Use relative URLs. **Add any new static file the app loads to `FILES` in `static/sw.js`**; `tests/test_app_shell.py` checks this for files index.html loads.
- `sw.js` opens the app from its cache and refreshes in the background, so an edit shows after one reload ("A new version is ready"). In development, tick "Bypass for network" in the browser's dev tools.
- New `GET /api/health`. When it doesn't answer, Coach says the computer can't be reached.
- Photo beta steps through moves one at a time; the video result plays the clip from the key mistake (part of Q15; the contact timeline is still open).
- Checked in headless Chromium at 390 and 320 px, light and dark, and offline. Not yet checked on a real iPhone.

## Claude, 2026-12-22 — Training: plans, workouts, timer, log
- New `static/training/`: `data.js` (30 workouts, 6 plans, 4 self-tests, all our own wording), `engine.js` (no DOM: workout -> steps, timestamp-based clock, plan dates, stats), `training.js` (screens under `#/train/...` and the full-screen player), `training.css` (everything scoped to `.training` / `.t-*`). No build step, no server calls. `training/index.html` runs the tab alone for development.
- State is one localStorage key, `training.v1`. Weights are always stored in kg. `clean()` in training.js guards loaded and imported data.
- Easy weeks carry `scale` on the plan phase and `E.scaled()` cuts sets, reps or time. Sessions keep a date each, so moving one or sliding the plan just edits dates.
- The clock catches up after a locked phone, but beeps can't play while locked, so the player holds a screen wake lock.
- Drills can link straight to a workout, e.g. `#/train/workout/quiet-feet`, `straight-arms`, `flag-practice`.
- Tests: `node --test tests/training.test.mjs` (also in CI). Checked in headless Chromium at phone sizes and offline. Not yet checked on a real iPhone (sound with silent mode, wake lock).

## Claude, 2026-12-22 — Training: bold look
- Coral = work, teal = rest, yellow = get ready, on every training screen.
- Player: the readout is drawn twice, light on the dark wall and dark on the colour. The colour copy (`.t-ink`) is clipped to a rocky edge that falls with the time left (`level()`). Steps of 30 s or less redraw every frame, longer ones 10 times a second. Reduced motion moves the edge once a second.
- A finished workout shows a summary screen (already saved) before the log entry.

## Claude, 2026-12-22 — Bold visual pass
- One dark palette (no light theme). Variable names in `static/app.css` are unchanged; `--coral`, `--yellow` and `--teal` are the hold colours. The tab bar floats and `--tabbar-h` is the total height it covers.
- `static/wall.js`: a real-time 3D climbing wall in one WebGL shader, no library, offline. The header comment has the API. It drops resolution on slow phones, stops drawing when off screen or after about 9 s without a touch, and draws a still frame with reduced motion. `Wall.create` returns null without WebGL; Home then shows a flat drawing and the video result hides the canvas.
- Home: one hold per weekday, lit on days climbed. Video result: one hold per hand hold, lit to the high point. Photo beta: arcs drawn on the photo and "Play the beta". Progress: a column of holds per attempt.
- Checked in headless Chromium with software rendering at 390 and 320 px, with reduced motion and offline. Frame rate on a real iPhone isn't measured yet.
- Finish screen: `topOut()` builds the 3D wall from `wall.js` with one hold per set (12 at most), below the text or beside it in landscape. Without WebGL it stays the flat yellow picture.

## Claude, 2026-12-22 — Video coach round from the Dec 21 research
- Contacts: hand point = index+pinky tips (wrist only if unseen), foot = toe (heel if unseen); spatial hysteresis: a contact starts within 6 cm and only ends past 1.6x that (`KEEP_MARGIN`).
- Says when it can't see: `verdict.unseen` (share of frames per limb), `visibility_note`, and per move `unseen` (limbs missing in >20% of that move's frames). Feet hidden >50% of the clip cut the quiet-feet / hips findings' weight to 0.3 and the detail says the count may be off.
- Pace: per move `rest_s` (still hips <0.15 body heights/s, both hands on, elbows >=150), `stall_s` (still otherwise), `active_s` = seconds - rest, `slow` if > 4 s. New finding `flow` ("Keep moving", drill "Two-second moves", workout `mileage`).
- Compare: the coach card compares with your BEST try on the problem (topped, then highest move, then fastest), not just the last.
- Photo cues: establishing cue on the first move; high step "start on straight arms with bent legs, foot only as high as you need"; high foot under a sloper -> flag/smear lower; sideways-pulling hold -> opposition foot on the other side. 75 tests pass. Clip testing on real footage is next (online clips, many climbers).

## Claude, 2026-12-22 — Updates show up right away
- Static files are sent with `Cache-Control: no-cache`, so browsers check for a new version on every load. Before, Chrome could keep showing the old page after an update.
- When the offline copy finds a new version and nothing has been touched yet, the page reloads itself once. After a touch it only offers "Reload", because a timer may be running.
- The 3D wall steps back on wide screens, so all holds fit on a computer too.

## Claude, 2026-12-22 — The wall, rebuilt in detail
- The raymarched wall was too heavy for real screens, so it dropped to a low resolution and looked blocky. `static/wall.js` now draws holds that were path traced in Blender beforehand, at full resolution, and only does the lighting live.
- `tools/wall/shapes.py` sculpts the holds as distance fields, `render.py` bakes each one to a grey 4x4 atlas (six light directions, sky, outline, normals, height, chalk, metal, grain) and `panel.py` paints the repeating wall. The files are in `static/wall/` and listed in `sw.js`. To redo one: `v/bin/python tools/wall/render.py static/wall jug` (about 2 minutes on 4 cores; needs `bpy scikit-image scipy pillow`).
- `Wall.create` has the same API. New: `fit:true` steps the camera back on wide canvases (Home and Coach use it; without it x runs from -1 to 1 at any width), and types 5 flake, 6 foot chip, 7 plywood volume. It needs WebGL 2 and fades in once its pictures have loaded.
- Climbed days glow, today has a chalk ring, and the day names are strips of tape. Neutral holds and volumes around the route are only scenery (`scenery()`).
- Checked in headless Chromium with software rendering. Frame rate on a real iPhone still isn't measured; the wall lowers its own resolution if frames take longer than 24 ms.
- Tuned on real climbers (2026-12-22): The Way Up dataset (22 clips, 15 climbers, labelled contacts). `eval/cache_twu_pose.py` + `eval/eval_twu.py`. Hand visibility cut-off 0.5 -> 0.05 (`HAND_MIN_VIS`), hand gap 0.7 s (`GAP_S_HAND`), feet unchanged: hand F1 0.48 -> 0.86 on the same clips the settings were picked on (no held-out set yet), feet 0.93. "Keep moving" severity capped at 0.6. TESTING.md section 4. Data stays out of git.

## Claude, 2026-12-22 — Training: one page, one Start
- Train has no sub-tabs. `trainView()` is a single page in the order a climber needs it: the week and the chosen day's session, a quick timer, workouts by goal, make your own, log. Colours, type and the 3D wall are unchanged.
- Colour rule: one coral button per screen (the next action), light means selected, yellow means done. Coral, teal and yellow only fill the screen inside the timer.
- "Start session" runs everything left of the day in one go. `playable(workouts, name)` joins them into one run (each block carries `part`, `src` and `climbs`, with at least 60 s to change over), and `minsOf()` counts minutes the same way so the card matches the timer. The button at the top left of the timer jumps between workouts (`Runner.jump`).
- Finishing asks one question, how hard it was (Easy 3, Moderate 5, Hard 8, All out 10). "Add notes" opens the full entry. Log entries can now carry `parts` (minutes per workout) and `grades`; older entries still load.
- Ending early saves the workouts that were started and offers "Continue session" for the rest.
- Next: check on a real iPhone that beeps play over music and the screen stays on.

## Claude, 2026-12-22 — Training: next weight, bests, short sessions
- Weighted exercises show the last weight and what to try next, on the workout page and beside the weight in the timer. `Engine.nextLoad` goes up one step only after every set was done and it felt moderate or easier, repeats after a hard day, and drops a step after an all-out day or four weeks away. It never raises finger loads for climbers under two years, or in a week that is already a big jump. The timer still starts on the last weight, so nothing goes up without a tap.
- Beating an earlier weight or boulder grade says "New best" on the finish screen, and Progress lists "Your best weights". New set entries carry `w` (workout id) and `of` (planned sets); older entries still count.
- "Move, skip or shorten" offers one or two shorter versions of today's session. `Engine.shorten` drops the extras first, then trims sets, and keeps the warm-up and main workout. Finishing one marks the day done.

- Video speed/memory (2026-12-22): alignment on 480 px copies (`SMALL_SIDE`), ~40 full-size frames kept (`FULL_KEEP`), pose streams the clip (`iter_frames`). Server caches (times, homographies, wall image) by the clip's sha256 from `/api/attempt/frame`, so `/api/attempt` only runs pose. Frames that barely overlap the reference are chained through the neighbour (`STRONG_MATCH`). 60 s clip: 67 s -> 34 s total, 2.3 GB -> 0.7 GB. TESTING.md section 5. Prompted by a real run on the owner's Mac (crowded wall, moving camera) that also found only 1 hand hold used: not reproduced yet, the clip couldn't be downloaded here.
- Wrong route check (2026-12-22): `attempt.hand_dwells` (hand still within 8 cm for 0.5 s, above the hips) and `off_route`: under 40% of dwells on the tapped route -> key mistake "off_route", no crux, per-move status "off route", no high-point scene in coach.js. The Way Up: 0/22 false alarms, 21/22 wrong routes caught. From the other thread's Chiba run (tap on yellow, climber on teal).

## Claude, 2026-12-22 — Projects
- `static/projects.js`: the climbs being worked on, saved in localStorage `projects` (`{name, grade, note, photo, tries:[ISO], sent, made}`). No server calls, so it works with the computer off. Video attempts (`attempts`) with the same problem name join the project and count as tries; a topped video marks it sent.
- Home shows the latest unsent project with "Add a try" and "I sent it" (both can be undone). Progress lists projects first; `#/progress/<name>` is one project with notes, tries per day, and its videos and comparison (moved there from the old Attempts list).
- "I sent it" opens a full-screen wall with one hold per try (12 at most) and can share it as a picture (`Wall.picture()`).
- Projects without a photo use `static/wall/hold-0..5.webp`, stills of the 3D wall.
- Tries count as climbing days on Home.

## Claude, 2026-12-22 — Training: every exercise animated
- The owner picked animated demos over filmed ones. Each exercise in the built-in workouts has a picture beside its name (workout page and timer); tapping it opens a sheet with a silent loop, two or three things to watch for, and for technical moves a link to a real video on YouTube.
- `static/training/demos.js` maps exercise names to loops, cues and links. Exercises the owner adds get a demo only if the name matches.
- Loops are `static/training/demos/*.mp4` (about 300 KB each) with a `.webp` still. `sw.js` keeps them in their own cache, `climb-demos`, fetched one by one after the app itself and only when their version changes. The page plays them from a blob, because Safari asks for byte ranges the offline copy can't answer.
- The look, as the owner asked for it: a real muscle figure on a plain background, no real people. Main muscles are coral, helpers amber, stretched ones teal. Working muscles visibly shorten and thicken (`Belly` in `anatomy.py`), and a badge marks each muscle's hardest (or longest) moment. The sheet shows the same curves as a chart you can drag along.
- `tools/figure/` makes them. `moves.py`, `board.py`, `climb.py`, `home.py` and `mobility.py` pose the body; `atlas_export.py` reads the Z-Anatomy atlas, `atlas.py` fits it to the body and `anatomy.py` builds and lights the figure. `shots_bar.py`, `shots_home.py`, `shots_stretch.py` and `shots_wall.py` say what each loop shows: camera, which muscles, how hard at each point, labels. `shoot.py` renders a shot, `label.py` draws the words, `pack.py` writes `demos/` and `versions` in `demos.js`.
- How hard each muscle works over a move follows a study where one is named at the shot (pull-up, half crimp). For the rest it follows from how the move loads the joints. All exact shapes are estimates and the app says so.
- The text for each loop (focus, what works, where to feel it) is `WORK` in `demos.js`.
- The anatomy is Z-Anatomy (CC BY-SA 4.0), derived from BodyParts3D, The Database Center for Life Science (CC BY-SA 2.1 Japan). Loops made with it must carry the credit (it is in the exercise sheet) and be shared under CC BY-SA 4.0.
- Form follows written coaching guides, not one person's footage. The YouTube links were found by search and not watched.
- Workout "Repeat and refine" (technique) follows the protocol of a small pilot study (Stien et al. 2024, https://pmc.ncbi.nlm.nih.gov/articles/PMC11250695/): four problems a session, at most five minutes each, twice a week. No significant difference between groups, and the workout page says so. It is not in a plan.

## Claude, 2026-12-23 — Tab bar lifted on iPhone
- In the home-screen app, pages shorter than the screen left the tab bar 62 px too high (the status bar's height; WebKit bug 313800). `html` in `app.css` now has a min-height of 100% plus the top safe area, so every page overflows slightly. Chromium can't show the bug, so check it on an iPhone.
- Self-tests and saved log entries (`#/train/test/...`, `#/train/entry/<id>`) light up Progress in the tab bar, because that is where they open from.

## Claude, 2026-12-23 — The app as a gym wall
- The owner found the app too wordy, its sections hard to tell apart, the titles bland and the look generic. Every section is now a panel bolted to the wall, edge to edge: purple for what to do now, blue for things to choose from, wood for tools and your own things. The rules are in the comment at the top of `app.css`.
- Tape and chalk replace cards. Coral tape is the next step, black tape the other buttons, white tape only names things. A chalk ring means chosen, a chalk tick means done, charts are chalk. Titles and big numbers are in Knewave, everything else stays in Archivo, including the timer's digits.
- `tools/wall/surface.py` paints it all: woven tape with torn ends (cut up for `border-image`), the panels, plywood, chalk marks (`rub.webp` is a mask) and the eight holds as cut-outs, which now stand for the eight training goals.
- Training text is about half as long. Workout lists draw each workout to scale (a mark for each effort, a gap for each rest). The exercise sheet shows the loop, one line and the chart; cues, muscles and credits fold out. The finger caution stays visible.
- `#/train/timer/<0-3>` opens a timer preset. `training.css` builds on `app.css` now, so `training/index.html` loads both.
- Later the same day: each weekday has its own hold colour (`--day-0..6`, Sunday first, in `app.css`) and the app wears today's: the wall's paint, the panels, the main tape and the open tab. `index.html` sets `data-day` before the first paint, `wearDay()` in `app.js` keeps it right, and `wall.repaint()` repaints the 3D wall. Tapping a day on Home puts its colour on every tab until today's hold is tapped, the app restarts or the day ends. The timer's work, rest and get-ready colours, warnings, muscles and hold roles never change. The panel names in the first point are now: the day's paint, `.deep` and `.wood`. `paint.webp` is grey and laid over any paint with hard-light.
- Tip of the day on Home links one video a day from the Paradigm Climbing YouTube channel; the list is `static/tips.js`.
- Gym reset (`gymReset` in localStorage: a date and a repeat in weeks) counts down on Home with one hold per day left, in that day's colour.
- A `url()` inside a CSS variable resolves against the stylesheet that uses it, so only `app.css` may use `--panel`, `--deep`, `--wood` and `--tape`.

## Claude, 2026-12-23: the game replaces Coach
- The owner dislikes Coach and wants a game like GIRP: photo of a climb, mark the holds, one button per limb. New tab Climb (`#/climb`), files in `static/game/`. Coach's code, tests and API stay, but nothing links to it; `#/coach` still opens it. Saved video attempts still show in their project.
- `engine.js`: Verlet body (4 torso points, 2 hands, 2 feet), limbs as ropes, muscles as one capped force on the torso. The cap depends on which limbs grip (`power`), so one arm can't pull up. Numbers were tuned with the bot in `tests/game.test.mjs`, which must top at least 9 of 12 random walls. Change a constant, run that test.
- Without a drag, `pick` chooses the next hold: hands follow `rank` (route distance to the finish), feet go as high as the next hand hold needs, or press on the bare wall for 3 seconds (`smear`).
- `draw.js` adds elbows and knees with two-bone IK; the physics doesn't know them.
- Climbs live in IndexedDB `climbwise/climbs`, not localStorage, because of the photos. The backup file has them under `climbs`; older backups without it leave the climbs alone.
- `climberSize` makes the climber tall enough to reach the biggest gap, so any marked route can be climbed. The slider overrides it.

## Claude, 2026-12-23: hold on, tire fast, and the climber is you
- The owner's asks: a photo of yourself is required and the climber is based on it; a limb lets go when its key does; one arm lasts under 3 seconds and tired arms come back slowly.
- `press` reaches and grips on contact, `release` lets go. The climb starts when both hands are held. On a touch screen feet use `step` and stay by themselves, because two thumbs can't hold four buttons; a thumb can slide from its hand down to the foot without the hand letting go. On a keyboard (E I F J, or Q W A S) a foot needs holding from its first press. E, I, F and J were chosen because cheap keyboards miss some presses when four neighbouring keys are down.
- A cancelled touch, a lost window or a hidden tab pauses the climb (`pause` in `play.js`) and it waits for both hands. Otherwise a notification would drop you.
- Tiredness is all in `endure` in `engine.js`. The test holds it in place: resting tops the practice wall, never resting falls off it, and one arm lasts 1 to 3 seconds.
- `me.js`: photo, oval, cut-out (colour histograms of the middle of the oval against its surroundings, then the part attached to the face), skin and shirt colours. If the colours are too alike it uses the plain oval. Kept in its own IndexedDB `climbwise-me`, left out of the backup, never sent to the server. A computer uses its live camera, a phone its camera app.

## Claude, 2026-12-23: real workouts level up the climber
- The owner's ask: the more you log, the more your character's stats go up. `static/game/stats.js` works four stats out of the training log (`training.v1` in localStorage) every time and only ever reads it, so old workouts count and a deleted entry takes its points along.
- A workout of 15 minutes or more is one point for what it trains (`TRAINS`). A day earns at most one point per stat, a week at most two for fingers and three for the rest, so overtraining doesn't pay. Points never fade. The curve is `1-exp(-points/25)`: level 2 after 3 finger workouts, 4 after 12, 9 after 50.
- `create({stats})` in `engine.js` turns 0 to 1 per stat into longer hangs (up to 25%), faster reaches and a stronger one-arm pull, faster recovery and longer smears. All zero is the game as it was. One arm can pass the owner's 3 seconds only with a high fingers level.
- `statsSeen` is what the Climb tab last showed (what is new is orange), `statsTold` what the message after a workout last knew.

## Claude, 2026-12-23: arms only, and a button to pull in
- The owner's ask: like GIRP, only arms, and another button pulls you in. Legs dangle. This replaces the foot controls, smearing and `step` described above.
- `pull(true)` in `engine.js` drives the chest towards the gripping hands with a capped force (1.6 g on one arm, 2.1 g on two). Without it only gravity, a little drag and a small lean act, so the body swings. Hands reach .72 m, and `climberSize` keeps the biggest gap within that. `play.js` also grows climbers saved before this.
- Costs in `endure`: one arm 2.8 s hanging, 1.7 s pulling; two arms 5 s pulling, and hanging on two straight arms recovers. In the tests an efficient bot tops the practice wall, and never resting or never letting go of the pull falls off it.
- Two thumbs hold the hands on a phone, so the pull bar runs under both: slide a gripping thumb down onto it, or use a third finger. A thumb that was aiming downwards has to leave the bar first. On a keyboard: E and I (or Q and W), space or shift.
- Holds marked `foot` in saved climbs stay in the data but nothing grips them, and the marker no longer offers the role. The practice wall lost its footholds.
- The Footwork stat is now Control (id `control`): technique and mobility calm the swing. It is worked out from the same log, so no progress is lost.

## Claude, 2026-12-24: tiredness you can see, your ghost, and gym levels
- The owner picked five ideas from other climbing games. These are the first three.
- Tiredness (`tired` in `play.js`, `trembling` in `draw.js`): gripping arms shake below 45% and the chest heaves faster. The edges darken and the picture blurs only while an arm that is really draining is low, so resting clears it. With reduced motion there is no shake or blur, only the dark edges.
- Ghost: `play.js` samples eight body points ten times a second in whole centimetres (`run.d`, three minutes at most). `game.js` keeps the fastest top, or the highest try until the first top, as `ghost` on the climb. The practice wall's is the record `practice` in the same store, which is why lists use `walls()` and only the backup uses `all()`. Changing the holds or size clears it.
- Climbs have a grade and are listed easiest first. When the reset day from Home (`lastReset` in `app.js`) has come, climbs photographed before it get `retired` and move to the Collection. They stay playable, and can be put back; `kept` remembers which reset someone undid.

## Claude, 2026-12-24: the weekly challenge
- `static/game/challenge.js` picks one training goal and one game goal each Monday, the same all week, and the next piece of gear as the prize. Training progress is counted from the log every time, never stored. Game progress and the week are in localStorage `challenge`, what you own and wear in `gear`.
- Fingers are never asked for on more than two days a week, and not at all from someone new to climbing. A day needs 10 minutes of the right kind. A test holds both in place.
- Gear is drawn in code in `draw.js`: colours, and patterns clipped to the shirt or shoe in its own frame. Nothing depends on missing a week: the prize waits until you earn it.

## Claude, 2026-12-24: sending a climb to a friend
- `static/game/share.js` makes one web page file with the game, the photo, the holds and your best run. The share sheet sends it (a computer downloads it), so there is no account, server or upload. About 1 MB.
- The friend races your ghost and is told who was faster. In your own list a climb from a friend carries `rival`; their ghost comes first until you beat it. "Open a climb from a friend" on the Climb tab reads the same file.
- Your face and skin colour go along only when you tick "Show my face", which is off every time. Without it the ghost has a plain head. Ids, dates and tries stay home. Files from others are data only: `clean` keeps what has the right shape and refuses the rest.
- iPhones show such a file as a preview without running it, so it says to open it on a computer or an Android phone, with the photo and the time to beat above it.

## Claude, 2026-12-24: three seconds, refilled by every new hold
- The owner found the tiredness too hard: "should be like 3 seconds and refreshed everytime you get to a new hold". This replaces the costs in `endure` described above and the slow recovery.
- One arm alone lasts 3 seconds, pulling or not, on any hold (a little longer with Fingers). Gripping a hold that hand wasn't just on fills both arms. With both hands on nothing drains, and straight arms come back in 4 seconds.
- Endurance was faster recovery, which no longer matters, so it now slows the water by up to 38%. It is worked out from the same log, so no progress is lost. Best times and ghosts are kept.

## Claude, 2026-12-24: online for friends
- The owner chose Cloudflare Pages so friends can try the app and send feedback. It serves `static/` only. No accounts: everyone's data is on their own phone.
- `serverUp()` in `app.js` asks `/api/health` when you mark a climb, and "Find the rest" shows only if the Python server itself replies. Cloudflare answers unknown addresses with the home page and status 200, so it checks the JSON, not the status.
