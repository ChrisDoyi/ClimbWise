"""Attempt check: contact detection, fundamentals and the end-to-end video path (no pose model)."""
from pathlib import Path
import runpy

import cv2
import numpy as np
import pytest
from fastapi.testclient import TestClient

import attempt
from analyze import Hold, build_moves
from attempt import Frame, find_contacts, foot_readjustments, judge

ROOT = Path(__file__).resolve().parents[1]
PPC = 2.0  # px per cm


def square_hold(i, x, y, r=12, role="hand"):
    contour = [[x - r, y - r], [x + r, y - r], [x + r, y + r], [x - r, y + r]]
    return Hold(i, x, y, (2 * r) ** 2, 2 * r / PPC, 1.0, 0.0, "jug", role=role, contour=contour)


def route():
    holds = [square_hold(1, 200, 800, role="start"), square_hold(2, 260, 640), square_hold(3, 180, 480),
             square_hold(4, 250, 320, role="finish"),
             square_hold(5, 170, 980, 6, "foot"), square_hold(6, 260, 960, 6, "foot"),
             square_hold(7, 210, 820, 6, "foot")]
    return holds


def body(lh, rh, lf, rf, bent=False):
    """Keypoints for a climber with hands and toes at the given points."""
    kp = np.zeros((33, 3), np.float32)
    kp[:, 2] = 1.0
    lh, rh, lf, rf = map(np.array, (lh, rh, lf, rf))
    hip = (lf + rf) / 2 + [0, -120]
    ls, rs = hip + [-25, -110], hip + [25, -110]
    for idx, p in ((11, ls), (12, rs), (23, hip + [-15, 0]), (24, hip + [15, 0])):
        kp[idx, :2] = p
    for s, hnd, (e, w, pk, ix) in ((ls, lh, (13, 15, 17, 19)), (rs, rh, (14, 16, 18, 20))):
        mid = (s + hnd) / 2 + ([40, 0] if bent else [0, 0])
        kp[e, :2] = mid
        for k in (w, pk, ix):
            kp[k, :2] = hnd
    for foot, (a, hl, t) in ((lf, (27, 29, 31)), (rf, (28, 30, 32))):
        for k in (a, hl, t):
            kp[k, :2] = foot
    return kp


def timeline(poses, fps=10):
    """poses: list of (seconds, kp) segments -> Frame list at fps."""
    out, t = [], 0.0
    for dur, kp in poses:
        for _ in range(int(round(dur * fps))):
            out.append(Frame(round(t, 2), kp))
            t += 1 / fps
    return out


H = {h.id: (h.x, h.y) for h in route()}
OFF = (500, 500)  # somewhere with no hold


def test_contact_needs_half_a_second():
    holds = route()
    frames = timeline([(1.0, body(H[1], H[1], H[5], H[6])), (0.3, body(H[2], H[1], H[5], H[6])),
                       (1.0, body(OFF, H[1], H[5], H[6]))])
    contacts = find_contacts(frames, holds, PPC)
    left = [c.hold for c in contacts if c.limb == "left_hand"]
    assert left == [1]   # the 0.3 s touch of hold 2 doesn't count


def test_short_dropout_is_bridged():
    holds = route()
    on, gone = body(H[1], H[1], H[5], H[6]), body(H[1], H[1], H[5], H[6])
    gone[[15, 17, 19], 2] = 0.0   # left hand not visible for one frame
    frames = timeline([(0.4, on), (0.1, gone), (0.4, on)])
    contacts = [c for c in find_contacts(frames, holds, PPC) if c.limb == "left_hand"]
    assert len(contacts) == 1 and contacts[0].t1 - contacts[0].t0 >= 0.7


def test_foot_replacement_is_counted():
    holds = route()
    frames = timeline([(1.0, body(H[1], H[1], H[5], H[6])), (0.5, body(H[1], H[1], OFF, H[6])),
                       (1.0, body(H[1], H[1], H[5], H[6]))])
    assert foot_readjustments(find_contacts(frames, holds, PPC)) == 1


def climb(bent=False, fidget=False, top=True):
    seq = [(1.5, body(H[1], H[1], H[5], H[6], bent)), (1.5, body(H[2], H[1], H[5], H[6], bent)),
           (1.5, body(H[2], H[3], H[7], H[6], bent))]
    if fidget:
        seq += [(0.6, body(H[2], H[3], OFF, H[6])), (0.8, body(H[2], H[3], H[7], H[6])),
                (0.6, body(H[2], H[3], H[7], OFF)), (0.8, body(H[2], H[3], H[7], H[6]))]
    if top:
        seq += [(1.5, body(H[4], H[3], H[7], H[6], bent)), (1.5, body(H[4], H[4], H[7], H[6], bent))]
    return timeline(seq)


def verdict(frames, angle=0.0):
    holds = route()
    moves = build_moves(holds, PPC, 175.0, angle)
    return judge(frames, find_contacts(frames, holds, PPC), holds, moves, angle)


def test_clean_send_has_no_key_mistake():
    v = verdict(climb())
    assert v["topped"] and v["reached"] == "4 of 4 hand holds"
    assert v["key_mistake"] is None
    assert "quiet feet" in v["went_well"]


def test_fidgety_feet_is_the_key_mistake():
    v = verdict(climb(fidget=True))
    assert v["foot_readjustments"] == 2
    assert v["key_mistake"]["key"] == "quiet_feet"
    assert "Silent feet" in v["key_mistake"]["drill"]


def test_bent_arms_on_overhang():
    v = verdict(climb(bent=True), angle=30)
    assert v["median_elbow_deg"] < 145
    assert v["key_mistake"]["key"] == "straight_arms"


def test_falling_names_the_crux_move():
    v = verdict(climb(top=False))
    assert not v["topped"] and v["reached"] == "3 of 4 hand holds"
    assert v["key_mistake"]["key"] == "crux"
    assert "hold 4" in v["key_mistake"]["title"]


# ---------------------------------------------------------------- end to end, fake pose model
@pytest.fixture
def wall_video(tmp_path, monkeypatch):
    monkeypatch.setenv("CLIMB_DETECTOR_WEIGHTS", str(tmp_path / "missing.pt"))
    (tmp_path / "samples").mkdir()
    with monkeypatch.context() as m:
        m.chdir(tmp_path)
        runpy.run_path(str(ROOT / "make_sample.py"))
    wall = cv2.imread(str(tmp_path / "samples" / "synthetic_wall.jpg"))
    path = tmp_path / "attempt.mp4"
    writer = cv2.VideoWriter(str(path), cv2.VideoWriter_fourcc(*"mp4v"), 20, (wall.shape[1], wall.shape[0]))
    rng = np.random.default_rng(0)
    for _ in range(15):   # phone still pointing at the floor while being set up
        floor = np.full(wall.shape, 170, np.uint8) + rng.integers(0, 6, wall.shape, dtype=np.uint8)
        writer.write(cv2.GaussianBlur(floor, (31, 31), 0))
    for i in range(80):   # a grey "climber" moving up the wall; the median frame removes it
        f = wall.copy()
        y = 1000 - i * 10
        cv2.rectangle(f, (600, y), (700, y + 180), (90, 90, 90), -1)
        writer.write(f)
    writer.release()
    return path


def fake_pose(frames, times, homs):
    """Climber goes hold 1 -> 2 -> 3 of the synthetic green route, then lets go."""
    pts = {"start": (450, 1080), "a": (380, 900), "b": (520, 760), "foot": (300, 1130)}
    plan = [(1.0, body(pts["start"], pts["start"], pts["foot"], pts["foot"])),
            (1.0, body(pts["a"], pts["start"], pts["foot"], pts["foot"])),
            (1.0, body(pts["a"], pts["b"], pts["foot"], pts["foot"])),
            (2.0, body(OFF, OFF, OFF, OFF))]
    out = timeline(plan)
    return out[:len(times)]


def test_check_attempt_end_to_end(wall_video):
    res = attempt.check_attempt(str(wall_video), (450 / 900, 1080 / 1200), pose_fn=fake_pose)
    assert len(res["route"]["holds"]) == 7   # the moving climber didn't break route reading
    v = res["verdict"]
    assert not v["topped"]
    near = {min(res["route"]["holds"], key=lambda h: (h.x - x) ** 2 + (h.y - y) ** 2).id
            for x, y in ((450, 1080), (380, 900))}
    assert {u["hold"] for u in v["hand_sequence"][:2]} == near
    assert v["key_mistake"]["key"] == "crux"


def test_attempt_endpoint(wall_video, monkeypatch):
    from server import app
    monkeypatch.setattr(attempt, "run_pose", fake_pose)
    with TestClient(app) as client:
        frame = client.post("/api/attempt/frame", files={"video": ("a.mp4", wall_video.read_bytes(), "video/mp4")})
        assert frame.status_code == 200 and frame.headers["content-type"] == "image/jpeg"
        r = client.post("/api/attempt", files={"video": ("a.mp4", wall_video.read_bytes(), "video/mp4")},
                        data={"tap_x": 0.5, "tap_y": 0.9})
    assert r.status_code == 200, r.text
    body_ = r.json()
    assert body_["verdict"]["key_mistake"]["drill"]
    assert body_["annotated"].startswith("data:image/jpeg;base64,")
    assert {"left_hand", "right_hand"} <= {c["limb"] for c in body_["contacts"]}


def test_attempt_endpoint_rejects_garbage():
    from server import app
    with TestClient(app) as client:
        r = client.post("/api/attempt", files={"video": ("a.mp4", b"not a video", "video/mp4")},
                        data={"tap_x": 0.5, "tap_y": 0.5})
    assert r.status_code == 400


def test_reference_view_skips_setup_frames(wall_video):
    frames, times, homs, view = attempt.reference_view(str(wall_video))
    wall = cv2.imread(str(wall_video.parent / "samples" / "synthetic_wall.jpg"))
    assert np.abs(view.astype(int) - wall.astype(int)).mean() < 8   # the wall, not the floor
    floor = [h for h, t in zip(homs, times) if t < 15 / 20]          # the first 15 of 20 fps
    assert floor and all(h == attempt.FAILED for h in floor)        # floor frames left out
    assert not any(isinstance(h, str) for h, t in zip(homs, times) if t >= 15 / 20)


def test_unexpected_errors_come_back_as_json(wall_video, monkeypatch):
    from server import app

    def boom(*a, **k):
        raise KeyError("oops")
    monkeypatch.setattr(attempt, "check_attempt", boom)
    with TestClient(app, raise_server_exceptions=False) as client:
        r = client.post("/api/attempt", files={"video": ("a.mp4", wall_video.read_bytes(), "video/mp4")},
                        data={"tap_x": 0.5, "tap_y": 0.9})
    assert r.status_code == 500 and "KeyError" in r.json()["detail"]


def test_pose_model_download_failure_is_explained(tmp_path, monkeypatch):
    monkeypatch.setattr(attempt, "POSE_MODEL", tmp_path / "pose.task")

    def offline(*a, **k):
        raise OSError("certificate verify failed")
    monkeypatch.setattr(attempt.urllib.request, "urlopen", offline)
    with pytest.raises(RuntimeError, match="download_pose_model.py"):
        attempt.ensure_pose_model()
    assert not (tmp_path / "pose.task").exists()


def test_route_follows_the_climbers_hands_not_a_straight_line():
    """Chris's clip: the route zig-zags left of the start->finish line; the straight corridor
    dropped the real holds. Holds the climber used, and holds near that path, stay."""
    holds = [square_hold(1, 400, 900, role="start"), square_hold(2, 150, 650), square_hold(3, 160, 420),
             square_hold(4, 420, 200, role="finish"), square_hold(5, 120, 540),   # near the path
             square_hold(6, 750, 500)]                                           # other route
    frames = timeline([(1.0, body(H1 := (400, 900), H1, (400, 1000), (420, 1000))),
                       (1.0, body((150, 650), H1, (400, 1000), (420, 1000))),
                       (1.0, body((150, 650), (160, 420), (400, 1000), (420, 1000))),
                       (1.0, body((420, 200), (160, 420), (400, 1000), (420, 1000)))])
    ids = attempt.route_from_contacts(holds, find_contacts(frames, holds, PPC))
    assert ids == {1, 2, 3, 4, 5}


def test_tap_on_a_start_tag_picks_the_hold_beside_it(monkeypatch, tmp_path):
    import analyze as pipeline
    monkeypatch.setenv("CLIMB_DETECTOR_WEIGHTS", str(tmp_path / "missing.pt"))
    img = np.full((1200, 900, 3), (200, 215, 225), np.uint8)
    for y in (1000, 750, 500, 250):
        cv2.ellipse(img, (450, y), (50, 35), 0, 0, 360, (60, 170, 40), -1)
    cv2.rectangle(img, (515, 990), (527, 1002), (60, 170, 40), -1)   # little green tag
    res = pipeline.analyze(img, (521, 996), marks=[(521, 996, "start"), (450, 250, "finish")])
    start = [h for h in res["holds"] if h.role == "start"]
    assert len(start) == 1 and abs(start[0].x - 450) < 5 and abs(start[0].y - 1000) < 5


def test_per_move_facts_and_comparison():
    fall = verdict(climb(fidget=True, top=False))
    send = verdict(climb())
    pm = {m["move"]: m for m in fall["per_move"]}
    assert pm[1]["reached"] and pm[1]["seconds"] == 1.5
    assert pm[2]["foot_replacements"] == 0 and not pm[3]["reached"]
    fidget_moves = verdict(climb(fidget=True))["per_move"]
    assert sum(m["foot_replacements"] for m in fidget_moves if m["reached"]) == 2
    cmp = attempt.compare_attempts(fall, send)
    assert cmp["topped"] == [False, True]
    assert cmp["biggest_difference"].startswith("Move 3: you got it this time")


def test_compare_endpoint_tolerates_junk():
    from server import app
    with TestClient(app) as client:
        ok = client.post("/api/compare", json={"before": {"per_move": [{"move": 1, "seconds": "x"}, 5]},
                                               "after": {"per_move": []}})
        bad = client.post("/api/compare", json={"before": 3})
    assert ok.status_code == 200 and bad.status_code == 422


def test_move_status_skipped_vs_came_off():
    v = verdict(climb(top=False))
    status = [m["status"] for m in v["per_move"]]
    assert status == ["done", "done", "came off"]


def slow_climb(bent):
    return timeline([(1.5, body(H[1], H[1], H[5], H[6], bent)), (6.0, body(H[2], H[1], H[5], H[6], bent)),
                     (6.0, body(H[2], H[3], H[7], H[6], bent)), (1.5, body(H[4], H[3], H[7], H[6], bent)),
                     (1.0, body(H[4], H[4], H[7], H[6], bent))])


def test_long_bent_arm_pauses_are_stalls_and_flag_pace():
    v = verdict(slow_climb(bent=True))
    m3 = v["per_move"][2]
    assert m3["stall_s"] > 4 and m3["slow"]
    assert any(f["key"] == "flow" for f in v["all_findings"])
    assert "Two-second" in next(f for f in v["all_findings"] if f["key"] == "flow")["drill"]


def test_long_straight_arm_pauses_are_rests_not_slow():
    v = verdict(slow_climb(bent=False))
    m3 = v["per_move"][2]
    assert m3["rest_s"] > 4 and not m3["slow"]
    assert all(f["key"] != "flow" for f in v["all_findings"])


def test_says_when_it_cannot_see_the_feet():
    frames = climb(fidget=True)
    for f in frames:
        f.kp = f.kp.copy()
        f.kp[[27, 28, 29, 30, 31, 32], 2] = 0.0   # feet out of frame
    v = verdict(frames)
    assert v["unseen"]["left foot"] == 1.0 and "left foot" in v["visibility_note"]
    assert all("left foot" in m["unseen"] for m in v["per_move"] if m["reached"])


def test_contact_survives_small_jitter_past_the_margin():
    holds = route()
    x, y = H[1]
    near = body((x + 12 + 6 * PPC + 3, y), H[1], H[5], H[6])   # just outside the 6 cm margin
    frames = timeline([(0.6, body(H[1], H[1], H[5], H[6])), (0.3, near), (0.6, body(H[1], H[1], H[5], H[6]))])
    left = [c for c in find_contacts(frames, holds, PPC) if c.limb == "left_hand"]
    assert len(left) == 1 and left[0].t1 - left[0].t0 >= 1.3


def test_way_up_label_parsing(tmp_path):
    import sys
    sys.path.insert(0, str(ROOT / "eval"))
    import eval_twu
    p = tmp_path / "x_holdUsage.csv"
    p.write_text('p1,startFrame,endFrame,framesOccluded\nrh 2,50,100,"60-70"\nlh2,75,150,\nrf w,10,20,\nlf 0,0,25,\n')
    assert eval_twu.load_truth(str(p)) == [("right_hand", 2, 2.0, 4.0), ("left_hand", 2, 3.0, 6.0), ("left_foot", 0, 0.0, 1.0)]


def test_attempt_reuses_alignment_from_frame_call(wall_video, monkeypatch):
    """The phone sends the same clip twice; the second call shouldn't align it again."""
    from server import app
    monkeypatch.setattr(attempt, "run_pose", fake_pose)
    calls = []
    real = attempt.reference_view
    monkeypatch.setattr(attempt, "reference_view", lambda p: calls.append(p) or real(p))
    data = wall_video.read_bytes()
    with TestClient(app) as client:
        assert client.post("/api/attempt/frame", files={"video": ("a.mp4", data, "video/mp4")}).status_code == 200
        r = client.post("/api/attempt", files={"video": ("a.mp4", data, "video/mp4")},
                        data={"tap_x": 0.5, "tap_y": 0.9})
    assert r.status_code == 200, r.text
    assert len(calls) == 1


def test_only_a_few_full_size_frames_are_kept(wall_video):
    small, times, full = attempt.read_frames(str(wall_video), keep_full=10)
    assert len(small) == len(times) > 40
    assert 8 <= len(full) <= 12
    assert max(small[0].shape[:2]) <= attempt.SMALL_SIDE


def test_climbing_another_route_is_not_called_a_fall():
    """Tap on the wrong color: the climber holds lots of things, few on the marked route."""
    holds = route()
    side = {k: (x + 400, y) for k, (x, y) in H.items()}   # a parallel route 2 m to the right
    seq = [(1.0, body(side[1], side[1], side[5], side[6])), (1.0, body(side[2], side[1], side[5], side[6])),
           (1.0, body(side[2], side[3], side[7], side[6])), (1.0, body(side[4], side[3], side[7], side[6])),
           (1.0, body(side[4], side[4], side[7], side[6]))]
    away = attempt.off_route(timeline(seq), holds, PPC)
    assert away and away["on_route"] == 0 and away["hand_holds"] >= 4


def test_climbing_the_tapped_route_is_not_off_route():
    assert attempt.off_route(climb(), route(), PPC) is None
    assert attempt.off_route(climb(top=False), route(), PPC) is None
