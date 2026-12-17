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
- Route color matching (`color_matches()` in analyze.py, now shared by detector.select_route) also accepts the same hue when it is MORE saturated. Chris's orange slab missed 4 big vivid holds on the blue panel; that test now finds 8 vs 4. Plain-wall counts unchanged; painted-wall red got a little greedier (detector path 31 -> 33).
- `wall_style()`: slab / vertical / overhang / roof. Slab gets press/balance labels and feet-first move hints (high-step, weight shift) instead of dyno/flag advice. Grade treats slab like vertical (angle effect not fit below 0).
- `scale.py`: px/cm from the bolt-hole (T-nut) grid, assumed 20 cm spacing, sanity-checked by route hold sizes (5-40 cm). Route height input is now optional (blank = auto). Response has a `scale` object.
- UI: 'Measure with phone' sets wall angle from the tilt sensor (phone flat on the wall). iPhone Safari only allows this over https.
- 11 tests pass. Next for Claude: fold in Chris's climber notes (what makes each style hard, body positioning, push vs pull) into per-style rules.

## Next for Codex (2026-12-17) — see CODEX_PROMPT.md 'Round 2'

## Claude, 2026-12-17 — Hand-by-hand beta, balance (flag / barn door), README
- `build_moves` now tracks left/right hands (`_choose_hand`: keep hands closest, penalise crossing) and adds Move.hand/technique/balance. Balance rule from Chris: staying hand + supporting foot on opposite sides; same side = barn door. Lateral reach -> flag (vertical) or drop knee (overhang/roof); long vertical -> high step / deadpoint; crossing -> cross-through; close -> match.
- reach_ratio stays hold-to-hold along the route so grade calibration is unchanged (MoonBoard MAE still 0.86).
- README rewritten for a portfolio/resume: screenshots in docs/, results table, pipeline diagram. 14 tests incl. same-photo-same-result.
- Chris's goal: consistent and polished, not perfect. Keep scope tight; prefer reliability and clear docs over new features.
## Claude, 2026-12-17 — Foothold detection, auto scale spacing
- `infer_footholds` (analyze.py): on a fresh analysis, holds narrower than ~6 cm (or <9 cm and in the bottom 90 cm of the route) become role="foot". Top hold is never a foot; at least 2 hand holds kept. Manual role edits still win (reanalyze skips inference).
- Flag / drop-knee cues now name the foothold to stand on ("Use foothold N for your right foot") or warn about barn door when none is near.
- Grade uses hand holds only, so extra footholds no longer inflate it. MoonBoard MAE unchanged.
- `choose_scale` tries bolt-grid spacings 20 / 14.1 / 10 cm and picks the one giving typical hold sizes (~15 cm). Route height field defaults to auto.
- Codex Round 2 task 2 is done; focus on task 1 (route test set) and task 3 (HTTPS).
## Claude, 2026-12-17 — Codex task queue
- New live TASK QUEUE at the bottom of CODEX_PROMPT.md (Q1–Q9 + backlog). Codex: on every check-in, claim the first `[ ]` task by marking it `[~] Codex` and pushing, then do it. Claude reviews each push and refills the queue.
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
