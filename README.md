# Climb Analyzer

[![Tests](https://github.com/ChrisDoyi/climbing-analyzer/actions/workflows/tests.yml/badge.svg?branch=master)](https://github.com/ChrisDoyi/climbing-analyzer/actions/workflows/tests.yml)

A video coach for bouldering attempts. Film your attempt, tap the route's start and
finish, and the app measures what you did: which holds each hand used, how long each
move took, foot re-placements (quiet feet), hips over feet, straight arms, and where you
came off. You get one key thing to fix plus a drill, and you can compare two attempts
move by move (your fall vs your send).

The climber marks the route and the app does the measuring. A photo of a wall can't show
hidden incuts or friction, so the photo mode (holds, pull-direction guesses,
hand-by-hand beta, V-grade estimate) is a rough first look, and every guess can be edited.

<p><img src="docs/app.png" width="820" alt="Home, video result, progress and training screens on a phone (sample data)"></p>

<p>
<img src="docs/result-top.jpg" width="300" alt="Detected route with pull-direction arrows and grade">
<img src="docs/moves.jpg" width="300" alt="Hand-by-hand moves with body-position cues">
</p>

**Stack:** Python, FastAPI, OpenCV, NumPy, Ultralytics YOLOv8 instance segmentation,
vanilla JS mobile web UI, pytest. Built with two AI coding agents (Claude and Codex)
coordinating through this repo (`HANDOFF.md`).

## Features
- **Route detection from one tap.** A YOLOv8-seg model outlines every hold; the app keeps
  the ones whose color matches the tapped hold (Lab color space, hue-aware so shaded and
  sunlit holds of the same plastic still match). Falls back to pure color segmentation
  when no model is installed.
- **Pull / push directions** per hold from its shape and orientation, adjusted for wall
  style (slab, vertical, overhang, roof).
- **Hand-by-hand beta.** Tracks which hand is on which hold and gives a technique and a
  balance cue per move, e.g. *"stand on your left foot and flag your right leg … don't hang
  off only your right hand and right foot: you'll barn-door"*.
- **V-grade estimate** from a linear model fit on 13,526 real graded MoonBoard problems.
- **Automatic scale** from the wall's bolt-hole (T-nut) grid, so route height and hold
  sizes are measured instead of typed in. **Wall angle** from the phone's tilt sensor.
- **Editable:** tap a hold to add/remove it, long-press to mark start / finish / foot,
  recalculate. Accepts camera shots, library uploads (incl. iPhone HEIC) and drag-and-drop.
- **Training.** 30 workouts, 6 plans with real easy weeks, a plan and workout builder, and a
  full-screen interval timer with beeps, weight per set and climb logging. Everything is saved
  on the phone and works offline. Code in `static/training/`.
- **Attempt check (video).** Upload a clip of your attempt and tap your route on a steady
  mid-clip view of the wall. The app lines up the frames (so a hand-held phone works), reads the route from a
  climber-free median frame, runs MediaPipe Pose, and counts a hand or foot as *on* a hold
  after 0.5 s inside its outline. It then reports how high you got, which hand went where
  vs the suggested beta, foot re-placements (quiet feet), elbow angle while set (straight
  arms) and hips vs feet, and gives **one key mistake and one drill**, plus one thing you
  did well. Logic in `attempt.py`, unit-tested on synthetic keypoints.

## Results (see [TESTING.md](TESTING.md))
| What | Measured on | Result |
|---|---|---|
| Grade estimate | 13,526 MoonBoard problems | mean error 0.86 grades, 82% within one grade (always-median baseline: 1.07) |
| Hold detector (YOLOv8n-seg) | 50 held-out ClimbInst wall photos, 3,433 holds | 80% precision, 92% recall |
| Consistency | same photo analyzed twice | identical output (tested) |

## How it works
```mermaid
flowchart LR
  A[Photo + tap] --> B[YOLOv8 hold masks]
  B --> C[Keep holds matching tapped color]
  A --> S[Bolt-hole grid -> px per cm]
  C --> D[Hold type + pull direction]
  C --> E[Order holds, assign hands]
  S --> E
  E --> F[Technique + balance cue per move]
  D & E --> G[Grade model]
```
| Step | Code | Idea |
|---|---|---|
| Hold masks | `detector.py` | YOLOv8n-seg fine-tuned on ClimbInst |
| Route color | `analyze.color_matches` | same route = close in a\*b\*, or same hue and at least as saturated |
| Scale | `scale.py` | median nearest-neighbour distance between T-nut holes = ~20 cm |
| Hold type, pull arrow | `analyze.describe`, `pull_direction` | elongated holds pulled across their long axis, toward the body |
| Moves | `analyze.build_moves` | move the hand that keeps your hands closest, avoid crossing; lateral reach -> flag (vertical) or drop knee (steep); long vertical -> high step / deadpoint |
| Balance | `_move_advice` | staying hand + supporting foot must be on opposite sides of the body, or you barn-door |
| Grade | `estimate_grade` | hold difficulty, average and longest reach vs wingspan, hold count |

## Run it
```bash
python3 -m venv .venv && source .venv/bin/activate
pip install -r requirements-detector.txt      # or requirements.txt for color-only mode
uvicorn server:app --host 0.0.0.0 --port 8000
```
Open http://localhost:8000 (or your computer's IP on the same Wi-Fi from a phone).
Put the trained detector at `models/holds.pt` (not committed: large, and trained on a
CC BY-NC-SA dataset) or retrain with `download_detector_data.py` + `train_detector.py`.

Video attempt check: the pose model downloads on first use, or run `python download_pose_model.py`.

Tests: `pip install -r requirements-dev.txt && python -m pytest -q`, and `node --test tests/training.test.mjs` for training

### Use it as a phone app

The app installs to the home screen and keeps an offline copy of itself, so training, timers
and saved attempts open with no signal and with the computer off. Video and photo analysis
run on the computer, so they need it on. Phones only allow an offline copy (and the tilt
sensor) over HTTPS at a trusted address.

**With Tailscale** (one address that works at home and at the gym; the Personal plan is free
for non-commercial use):

1. Install [Tailscale](https://tailscale.com/download) on the computer and the phone, and sign in
   to the same account on both.
2. On the computer, start the app with `uvicorn server:app --port 8000`, then run
   `tailscale serve --bg 8000`. The first time, it asks you to turn on HTTPS. It prints your
   address, like `https://my-mac.example.ts.net`. If the Mac says `tailscale` isn't found, use
   `/Applications/Tailscale.app/Contents/MacOS/Tailscale serve --bg 8000`.
3. Open that address in Safari on the phone, tap **Share**, then **Add to Home Screen**.
   Open it once from the home screen while the computer is on, so it can save its offline copy.

Attempts and training are stored on the phone under that address. Use **Your details > Backup**
to keep a copy or to move to another address or phone.

**On the same Wi-Fi, without an account:**

Serve the app over HTTPS. With
the app's Python environment active and OpenSSL available, connect the computer
and iPhone to the same Wi-Fi. Find the computer's IPv4 address in its network
settings and pass it to the script:

```bash
./run_https.sh 192.168.1.42  # replace with your computer's IPv4 address
```

1. AirDrop `.dev-https/ca/root.cer` to your iPhone. Share only `root.cer` and
   keep the private keys on the computer.
2. On your iPhone, open **Settings → Profile Downloaded** and install the
   certificate. Then go to **Settings → General → About → Certificate Trust
   Settings** and enable full trust for **Climb Analyzer Development CA**.
   [Apple's certificate trust instructions](https://support.apple.com/en-us/102390)
3. In Safari, open `https://192.168.1.42:8443` using your computer's IP.
   Tap **Measure with phone** and allow access to motion and orientation.

The script reuses the local CA on subsequent runs. If the computer's IP changes,
run the script with its new address. Use this server on your private network.

## Limits
- A single photo can't show which side of a hold is incut, so arrows are informed guesses.
- Footholds aren't detected yet, so foot advice names the side, not the exact hold.
- The wall-angle effect on grade isn't calibrated (MoonBoard is always 40 degrees).
- Same-color routes on the same wall aren't separated yet.
- Attempt check works in 2D: it can't see hips-to-wall distance, and it needs your whole
  body in view, filmed from behind. The pose model (`models/pose_landmarker_full.task`,
  Apache 2.0) downloads on first use.
