# Test results on real climbs

## 1. Grade guesser vs. 13,526 real graded MoonBoard problems
Data: MoonBoard 2016 problems scraped by the public `jrchang612/MoonBoardRNN` repo
(30,642 problems; kept benchmarks or problems with 5+ repeats so the grade is trustworthy).
Font grades converted to V (6B/6B+ = V4 ... 8B+ = V14). All on a 40° wall, so V4 and up only.
Run: `git clone --depth 1 https://github.com/jrchang612/MoonBoardRNN` then
`python -I eval/eval_moonboard.py MoonBoardRNN/raw_data`.

| Grader | Exact | Within 1 grade | Mean error (grades) |
|---|---|---|---|
| Original hand-tuned formula | 8.7% | 32.1% | 2.20 (over-graded by ~1.9) |
| Always guess the median (baseline) | 26.7% | 82.4% | 1.07 |
| **New formula now in analyze.py** | **35.0%** | **81.9%** | **0.86** |
| Best linear fit, full hold ratings (5-fold CV) | 44.7% | 86.8% | 0.71 |

The new formula's weights were fit on these same problems, so its row is not a held-out score. The last row is
cross-validated, but it uses the MoonBoard's own hold ratings, which a photo can't give. "Within 1 grade" is not
better than the baseline: most problems are V4 to V6, so guessing the median is already close. The gains are in
exact grades and mean error.

What we learned:
- The original formula was worse than guessing. It counted steepness far too heavily.
- What actually predicts grade: hold quality (strongest), average move length vs. wingspan,
  longest move, and number of holds (fewer = harder).
- The app squeezes hold quality into 6 hold-type buckets, which costs accuracy (0.86 vs 0.71 error).
  Better hold typing will directly improve grades.
- Like the published UMass Lowell thesis, it under-grades hard climbs (V8+ predicted ~2 low) and
  over-grades easy ones. 16–26 examples per grade is the norm in gym datasets; this is expected.
- The wall-angle adjustment for non-40° walls is a guess (1 grade per 12°). It needs gym data.

## 2. Hold detection on real gym photos
Photos from public GitHub repos (`tonylay7/bouldering_route_classification`,
`Csanicoder/climbing_route_detection`). The photos aren't ours, so they aren't in this repo.

- **Grey/plain walls: works well after a fix.** The first version matched color with HSV and only caught
  the shadowed half of lit holds and ~6 of ~13 green holds. Switching to Lab color (ignore lightness,
  compare only the color channels) found 13/13 green holds and 11 purple holds including whole volumes.
- **Painted multicolor walls: fails.** Yellow and red routes merge with yellow/orange painted sections
  and pick up 25–35 "holds". Color alone can't tell a hold from paint. This needs a trained hold
  detector (YOLO/Mask R-CNN) and then color filtering only inside detected holds.
- Hold numbering is plain bottom-to-top, so sequences zig-zag when feet and hands are mixed.

## 3. YOLOv8n-seg hold detection

Fine-tuned Ultralytics YOLOv8n-seg on the
[ClimbInst dataset](https://huggingface.co/datasets/ClimbVision/ClimbInst).
One class covers both climbing holds and volumes. The pinned download script
samples 192 training and 48 validation photos from the original splits using
seed 42. Evaluation uses all 50 photos in the publisher's independent test
split. The release does not provide wall IDs for an independent audit of
physical-wall overlap.

```sh
pip install -r requirements-detector.txt
python download_detector_data.py --train-limit 192 --val-limit 48
python train_detector.py --epochs 10 --imgsz 640 --batch 4
```

This run used Ultralytics 8.4.244 and PyTorch 2.11 CUDA 12.8 on an RTX 3080.
Training uses the validation split to pick the best checkpoint. The test
script applies the app's inference settings (960 px model input, confidence
0.25, maximum 500 masks per image). It matches detections to test polygons
one-to-one in confidence order at mask IoU ≥ 0.50 and reports micro-averaged
precision and recall across all photos. This measures hold detection before
the Lab route-color filter.

| Test photos | Labeled instances | True positives | False positives | False negatives | Mask precision | Mask recall |
|---:|---:|---:|---:|---:|---:|---:|
| 50 | 3,433 | 3,151 | 788 | 282 | 80.0% | 91.8% |

### Painted-wall smoke test

I ran both paths on the original
[painted-wall photo](https://github.com/Csanicoder/climbing_route_detection/blob/master/dataset/val/test_image2.jpg)
that color matching alone failed on. Both paths used the same source-pixel taps and
default color tolerance.

| Tap (x, y) | Color-only selections | Detector + Lab selections |
|---|---:|---:|
| Red (2254, 1975) | 36 | 21 |
| Yellow (1276, 1822) | 62 | 4 |

The detector removed large paint blobs in this photo. The yellow selection
still missed visible yellow rails, and the red selection still included
similarly colored holds. These counts describe the selected instances.
Route membership was not independently labeled for these taps.

Copy the printed best checkpoint to `models/holds.pt` to enable it locally.
To evaluate it again, run `python train_detector.py --evaluate models/holds.pt`.
The [dataset terms](https://huggingface.co/datasets/ClimbVision/ClimbInst/blob/7a0b29a83e7db05caedcab68cbbc41bb28c29840/LICENSE)
specify CC BY-NC-SA 4.0.

## Same-color route separation (Q2, 2026-12-17)
Connected-group selection with a max gap of 10x the median hold size. Painted wall (test_image2.jpg, red tap): 21 holds before and after (3x gap gave 2, cutting the route). On image (108), 3x made results depend on which hold you tap (3 to 11 of ~18 holds); 10x gives the same counts as before. It separates same-color routes that are far apart; the painted-red over-selection is still open.

## Large photo analysis (Q5, 2026-12-17)

Photo detection and overlay rendering use up to 1600 pixels on the longest side.
The API returns `image_width`, `image_height` and `polygon` in the preview's
working coordinates. Use those polygons for route edits. The
`original_image_width`, `original_image_height` and `original_polygon` fields
map each result onto the decoded original photo, with `original_x` and
`original_y` for hold centers.

`/api/analyze` reports `timing_ms` from upload decode through overlay JPEG
encoding and result preparation. This excludes network transfer and multipart
parsing. On an Apple silicon Mac with Python 3.11.15 and OpenCV 5.1.0, I analyzed
the painted-wall red tap in color mode with 12 sequential measurements per
input after a warm-up:

| JPEG input | Working image | Median | Range |
|---|---|---:|---:|
| 3048 × 4064 original | 1200 × 1600 | 160 ms | 157–177 ms |
| 1200 × 1600 resized and re-encoded | 1200 × 1600 | 103 ms | 100–122 ms |

The re-encoded photo selected 36 regions, compared with 37 for the original.
JPEG recompression can change the colors used for selection. The lossless
4000 × 3000 regression fixture returns the same seven holds, moves and grade
as its 1600 × 1200 resize, and its returned polygons can be edited and resubmitted.

## 4. Video coach: hold contacts vs hand-labelled climbs (The Way Up, 2026-12-22)
Data: [The Way Up](https://zenodo.org/records/15196867) (CC BY 4.0, arXiv 2505.12854): 22 clips of 15
different climbers on two indoor routes, fixed camera, every hand and foot hold contact labelled by frame.
The data (~21 GB) is not in this repo. Run `python eval/cache_twu_pose.py <folder>` once (MediaPipe pose
at 8.3 fps), then `python eval/eval_twu.py <folder>` (about 1 s, so settings are cheap to try).

"Pairs" = did we find each (limb, hold) the climber used. "Frames" = on sampled frames, is the limb on the
right hold (recall over labelled contact frames, precision over frames where we claim a contact).

| Setting | Hands pair F1 | Hands frame recall / precision | Feet pair F1 | Feet frame recall / precision |
|---|---|---|---|---|
| Before (wrist+fingers, visibility >= 0.5) | 0.48 | 0.15 / 0.88 | 0.93 | 0.91 / 0.87 |
| Now (fingertips, hand visibility >= 0.05, 0.7 s hand gap) | 0.86 | 0.67 / 0.80 | 0.93 | 0.91 / 0.87 |

Why it changed: filmed from behind, MediaPipe scores hands as barely visible (median 0.23 during a
labelled contact) even though 60% of those hand points are within 6 cm of the hold, so the old 0.5
cut-off threw most hand contacts away.

Caveat: the new settings were picked on these same 22 clips, so there is no held-out test yet and the
"Now" row is optimistic. Split by climber, p1-p5 and p6-p10 score alike (hand F1 0.85 and 0.86), which
suggests the settings aren't fit to a few people, but that is not an independent test. The paper reports
83.5% per-limb accuracy with MediaPipe, measured differently.

Coaching on the same clips: the key mistake was "Keep moving" on 13, straight arms on 4, quiet feet on 2,
came off on 1, none on 2. These are mostly onsight route climbers: labelled time between new hand holds
has a median of 3.8 s (45% over 4 s). "Keep moving" is capped below clear form faults, because slowness
is often a symptom of them. None of this has been checked against a coach's judgement.

## 5. Video speed, memory and a moving camera (2026-12-22)
60 s clip (The Way Up p1, 720x1280, 25 fps), this container (4 CPUs), MediaPipe pose included:

| | Wall view (`/api/attempt/frame`) | Check (`/api/attempt`) | Peak memory |
|---|---|---|---|
| Before | 21 s | 46 s (aligned the clip again) | 2.3 GB |
| Now | 11 s | 23 s (reuses the alignment from the first call) | 0.7 GB |

Alignment runs on 480 px copies with 800 ORB features; only ~40 full-size frames are kept for the
wall image, and pose streams through the clip at full size (pose on 480 px copies lost ~5 points of
hand F1 on The Way Up, so it was not used). Hand-held test (a 600x1100 window drifting and rotating
over a real clip, true motion known): 1.1 px median error. Camera tilting up 700 px to follow the
climber with a 500 px tall view: before, 13 of 120 frames were lost and some were off by up to 30 px;
now all 120 align (median 1.0 px, worst 4.2 px) by chaining through the neighbouring frame.

## 6. "This doesn't look like the route you tapped" (2026-12-22)
A real run with a tap on the wrong color reported a fall at hold 1. Now, when the
climber's hands stay put somewhere at least 4 times and under 40% of those places are holds of the
tapped route, the key mistake says so instead (`attempt.off_route`). On The Way Up, each clip was
checked against its own route and against the other route on the same wall: 0 of 22 false alarms
(own route: 59-97% of hand holds on it), 21 of 22 wrong routes caught (8-42%). The 40% line was
picked on these clips.
