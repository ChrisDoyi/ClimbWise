# Test results on real climbs (2026-12-17)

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
`Csanicoder/climbing_route_detection`). Outputs in `test_results/`.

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
behind the failure examples. Both paths used the same source-pixel taps and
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
