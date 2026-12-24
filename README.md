# ClimbWise

[![Tests](https://github.com/ChrisDoyi/climbwise/actions/workflows/tests.yml/badge.svg?branch=master)](https://github.com/ChrisDoyi/climbwise/actions/workflows/tests.yml)

Turn a photo of a real climb into a physics game on your phone. Take the photo, tap the holds, and climb it
yourself: the climber wears your face. You have a button per hand and one to pull in, and letting go of a button lets go of the wall. ClimbWise also has training plans, a full-screen interval
timer, animated exercises and a log of the climbs you're working on.

<img src="docs/game.jpg" alt="Three phone screens of the climbing game: fitting a head in an oval, the climber on a gym wall with two hand buttons and a pull bar, and an arm giving out">

<img src="docs/app.jpg" alt="Four phone screens: climbing days this week, a video coach result, the training page, and a pull-up with its working muscles">

*Screens use sample data.*

## Highlights

- **Climb your own wall.** Arms only: one button per hand and one to pull in. A hand stays on only while you hold its
  button, and the body hangs and swings below it. Pulling in gets you to the next hold. One arm lasts three
  seconds, and every new hold fills you up again.
  Inspired by Bennett Foddy's [GIRP](https://foddy.net/blog/2011/03/girp/), with its own code and art.
- **You're the climber.** A photo of you comes first. The phone cuts out your head and picks up your skin and shirt
  colors. The photo never leaves the device and isn't in the backup.
- **Race yourself.** Your best climb goes up beside you as a ghost. Arms shake and the picture blurs just before they give out.
- **A challenge every week.** One goal in training and one in the game unlock shirts, shoes and chalk bags for your climber.
- **Send a climb to a friend.** They get one file with the climb and the game in it, and try to beat your time. Your face stays out of it unless you tick the box.
- **Your gym as levels.** Climbs are listed by grade. On your gym's reset day the old ones move to a collection you can still play.
- **Real workouts level you up.** What you log in Train raises your climber's fingers, power, endurance and control.
  Long days and extra finger days earn nothing more, and rest never costs a level.
- **Holds from a tap.** A tap outlines the hold by its color on the phone. "Find the rest" asks the computer for the
  other holds of that route.
- **Video coach** (no longer linked in the app, still at `#/coach`)**.** Lines up the frames of a hand-held clip, removes the climber to read the wall, tracks the body with
  MediaPipe Pose and matches hands and feet to holds. It says so when it couldn't see a limb, or when you seem to have
  tapped a different route from the one you climbed. Two attempts can be compared move by move.
- **Photo beta.** From a photo and a tap, it outlines the route's holds, guesses the pull direction of each, suggests
  a hand-by-hand sequence with body-position cues, and gives a rough V-grade. Every guess can be edited.
- **Training.** 31 workouts, 6 plans, a workout builder and a timer with beeps and weight per set. 44 loops
  show which muscles work and when.
- **Works offline.** It installs to the home screen. The game, training and projects work with no signal and stay on
  the phone. Finding a whole route from one tap runs on your own computer, and
  the button only shows when that answers.

## Results

Methods, caveats and failures are in [TESTING.md](TESTING.md).

| What | Measured on | Result |
|---|---|---|
| Hold detector (YOLOv8n-seg, fine-tuned) | 50 test photos, 3,433 labelled holds (ClimbInst) | 80% precision, 92% recall |
| Which holds each hand used | 22 labelled clips of 15 climbers (The Way Up) | F1 0.86, up from 0.48. Tuned on these same clips |
| Which holds each foot used | same clips | F1 0.93 |
| Wrong route tapped | same clips | 21 of 22 caught, 0 of 22 false alarms. Tuned on these same clips |
| Grade estimate | 13,526 MoonBoard problems, also used to fit it | mean error 0.86 grades, against 1.07 for always guessing the median |
| 60 s video, after optimising | 4-CPU container | 67 s down to 34 s, peak memory 2.3 GB down to 0.7 GB |

## How it works

```mermaid
flowchart LR
  V[Video] --> F[Line up frames<br>ORB + homography]
  F --> W[Wall without the climber<br>median frame]
  F --> P[Body keypoints<br>MediaPipe Pose]
  W --> H[Route's holds<br>YOLOv8 + Lab color]
  T[Start and finish taps] --> H
  H --> C[Hand and foot contacts]
  P --> C
  C --> J[Timing, feet, elbows, hips]
  J --> K[One fix + one drill]
```

| Part | Code |
|---|---|
| Video coach: alignment, contacts, findings, comparison | `attempt.py` |
| Photo analysis: route color, pull direction, moves, grade | `analyze.py` |
| Hold detector and its training | `detector.py`, `train_detector.py`, `download_detector_data.py` |
| Real-world scale from the wall's bolt-hole grid | `scale.py` |
| API | `server.py` |
| Phone app, with no framework or build step | `static/` |
| The climbing game: physics, drawing, marking holds | `static/game/` |
| Real-time 3D wall in WebGL | `static/wall.js`, holds baked in Blender by `tools/wall/` |
| Training plans, timer and log | `static/training/` |
| Exercise animations | `tools/figure/` |
| Tests and evaluations | `tests/`, `eval/` |

**Stack:** Python, FastAPI, OpenCV, NumPy, Ultralytics YOLOv8, MediaPipe, JavaScript, WebGL 2, service worker, Blender,
pytest, GitHub Actions.

## How it was built

I built ClimbWise by directing two AI coding agents, Claude and Codex, which wrote the code. I set the direction, brought
the climbing knowledge, tested it on real climbs and decided what to change. The agents handed work to each other through a
[development log](docs/dev-log.md), and the tests run on every push.

## Run it

```bash
git clone https://github.com/ChrisDoyi/climbwise.git && cd climbwise
python3 -m venv .venv && source .venv/bin/activate
pip install -r requirements.txt
python -m uvicorn server:app --port 8000
```

Open http://localhost:8000. To try the photo mode without a gym, use `samples/synthetic_wall.jpg`. The pose model
downloads the first time you check a video.

This finds holds by color. For the trained detector, install `requirements-detector.txt`, then train it with
`download_detector_data.py` and `train_detector.py` ([steps](TESTING.md#3-yolov8n-seg-hold-detection)) and put the result at
`models/holds.pt`. The weights aren't included because their training data is licensed for non-commercial use.

Tests: `pip install -r requirements-dev.txt && python -m pytest -q`, and `node --test tests/training.test.mjs tests/game.test.mjs tests/stats.test.mjs tests/challenge.test.mjs tests/share.test.mjs`.

### Put it online for friends

`static/` works on any plain web host, without Python: everything except "Find the rest" and converting HEIC photos.
Each person's data stays on their own phone. On [Cloudflare Pages](https://pages.cloudflare.com/), connect the repository
(it can be private), leave the build command empty, set the output directory to `static` and add the variable
`SKIP_DEPENDENCY_INSTALL` = `1`, since the site doesn't need the Python packages.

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
   Settings** and enable full trust for **ClimbWise Development CA**.
   [Apple's certificate trust instructions](https://support.apple.com/en-us/102390)
3. In Safari, open `https://192.168.1.42:8443` using your computer's IP.
   Tap **Measure with phone** and allow access to motion and orientation.

The script reuses the local CA on subsequent runs. If the computer's IP changes,
run the script with its new address. Use this server on your private network.

## Limits

- A photo can't show which side of a hold is incut, so pull directions are informed guesses.
- Two routes of the same color close together can still be merged. Tapping start and finish helps.
- The grade model only learned from MoonBoard problems at 40 degrees, V4 and up. Other angles are an estimate.
- Video is judged in 2D. It can't see how far your hips are from the wall, and it needs your whole body in view from behind.
- The coaching hasn't been checked against a human coach, and hold contacts still need a test on climbers it wasn't tuned on.
  On one crowded wall with a moving camera, it found 5 of the roughly 8 or 9 hand holds used.

## Credits

- Exercise loops in `static/training/demos/`: anatomy from [Z-Anatomy](https://www.z-anatomy.com) (CC BY-SA 4.0), derived
  from BodyParts3D, The Database Center for Life Science (CC BY-SA 2.1 Japan). The loops are shared under
  [CC BY-SA 4.0](https://creativecommons.org/licenses/by-sa/4.0/).
- Detector training data: [ClimbInst](https://huggingface.co/datasets/ClimbVision/ClimbInst) (CC BY-NC-SA 4.0). Not included.
- Labelled climbs for evaluation: [The Way Up](https://zenodo.org/records/15196867) (CC BY 4.0). Not included.
- Graded problems: [MoonBoardRNN](https://github.com/jrchang612/MoonBoardRNN). Not included.
- [Archivo](https://github.com/Omnibus-Type/Archivo) and [Knewave](https://fonts.google.com/specimen/Knewave) typefaces (SIL Open Font License 1.1).
- [Ultralytics YOLOv8](https://github.com/ultralytics/ultralytics) (AGPL-3.0), an optional install, and
  [MediaPipe](https://github.com/google-ai-edge/mediapipe) (Apache 2.0).
