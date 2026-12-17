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
