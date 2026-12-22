import json
from pathlib import Path
import runpy
from types import SimpleNamespace

import cv2
from fastapi.testclient import TestClient
import numpy as np
import pytest

import analyze as pipeline
import detector
from server import app


ROOT = Path(__file__).resolve().parents[1]


@pytest.fixture
def synthetic_wall(tmp_path, monkeypatch):
    monkeypatch.setenv("CLIMB_DETECTOR_WEIGHTS", str(tmp_path / "missing.pt"))
    (tmp_path / "samples").mkdir()
    with monkeypatch.context() as fixture:
        fixture.chdir(tmp_path)
        runpy.run_path(str(ROOT / "make_sample.py"))
    return (tmp_path / "samples" / "synthetic_wall.jpg").read_bytes()


@pytest.fixture
def client():
    with TestClient(app) as test_client:
        yield test_client


def upload(photo):
    return {"image": ("synthetic_wall.jpg", photo, "image/jpeg")}


def analyze_photo(client, photo):
    return client.post("/api/analyze", files=upload(photo),
                       data={"tap_x": 450 / 900, "tap_y": 1080 / 1200})


def test_color_fallback_finds_seven_green_holds(synthetic_wall):
    image = cv2.imdecode(np.frombuffer(synthetic_wall, np.uint8), cv2.IMREAD_COLOR)
    result = pipeline.analyze(image, (450, 1080))
    assert len(result["holds"]) == 7
    assert all(image[round(hold.y), round(hold.x), 1] > 150 for hold in result["holds"])


def test_analyze_response_keeps_legacy_keys(client, synthetic_wall):
    result = analyze_photo(client, synthetic_wall)
    assert result.status_code == 200
    data = result.json()
    assert {"holds", "moves", "grade", "warning", "annotated"} <= data.keys()
    assert data["detector"] == "color"
    assert data["annotated"].startswith("data:image/jpeg;base64,")
    assert {"grade", "low", "high", "score", "why"} <= data["grade"].keys()
    assert len(data["holds"]) == len(data["candidates"]) == 7
    assert len(data["moves"]) == 6
    assert data["image_width"] == 900
    assert data["image_height"] == 1200
    assert all(len(hold["polygon"]) >= 3 for hold in data["holds"])


def test_analyze_reports_yolo_even_when_no_holds_are_detected(client, synthetic_wall, tmp_path,
                                                         monkeypatch):
    weights_path = tmp_path / "holds.pt"
    weights_path.touch()
    monkeypatch.setenv("CLIMB_DETECTOR_WEIGHTS", str(weights_path))

    def load_model(weights):
        assert weights == weights_path.resolve()
        return SimpleNamespace(predict=lambda *args, **kwargs: [SimpleNamespace(masks=None)])

    monkeypatch.setattr(detector, "_load_model", load_model)
    result = analyze_photo(client, synthetic_wall)
    assert result.status_code == 200
    assert result.json()["detector"] == "yolo"
    assert result.json()["holds"] == []


def test_reanalyze_respects_roles_and_skips_segmentation(client, synthetic_wall, monkeypatch):
    original = analyze_photo(client, synthetic_wall).json()
    candidates = {hold["id"]: hold for hold in original["candidates"]}
    candidates[2]["role"] = "foot"
    candidates[3]["included"] = False
    candidates[5]["role"] = "start"
    candidates[6]["role"] = "finish"

    def unexpected_segmentation(*args, **kwargs):
        pytest.fail("Reanalysis must use the submitted polygons without segmentation")

    monkeypatch.setattr(pipeline, "segment_route", unexpected_segmentation)
    monkeypatch.setattr(pipeline, "detect_masks", unexpected_segmentation)
    response = client.post("/api/reanalyze", files=upload(synthetic_wall),
                           data={"holds": json.dumps(list(candidates.values()))})
    assert response.status_code == 200
    data = response.json()
    holds = {hold["id"]: hold for hold in data["holds"]}
    assert set(holds) == {1, 2, 4, 5, 6, 7}
    assert holds[2]["role"] == "foot"
    assert holds[5]["role"] == "start"
    assert holds[6]["role"] == "finish"
    assert holds[5]["polygon"] == candidates[5]["polygon"]
    assert all(hold["pull_label"] for hold in holds.values())
    # Hold 1 keeps its automatic start role and 5 is marked start, so the climber starts
    # with one hand on each (1 and 5). Moves are per hand: each move goes from the
    # moving hand's current hold, and the two finishes (6, 7) come last.
    assert [(move["frm"], move["to"]) for move in data["moves"]] == [
        (5, 4), (4, 6), (1, 7),
    ]
    assert all(move["hand"] in ("left", "right") for move in data["moves"])
    assert data["grade"]["score"] != original["grade"]["score"]
    assert next(hold for hold in data["candidates"] if hold["id"] == 3)["included"] is False


def _hold(i, y, role):
    from analyze import Hold
    return Hold(id=i, x=100.0, y=y, area=100.0, width_cm=10, elongation=1, angle_deg=0,
                kind="jug", role=role)


def test_marked_start_and_finish_are_sequence_endpoints():
    from analyze import build_moves, order_hand_holds
    holds = [
        _hold(1, 900, "hand"),     # lowest hold, but not the start
        _hold(2, 700, "start"),
        _hold(3, 500, "hand"),
        _hold(4, 100, "hand"),     # highest hold, but not the finish
        _hold(5, 300, "finish"),
        _hold(6, 950, "foot"),
    ]
    assert [h.id for h in order_hand_holds(holds)] == [2, 1, 3, 4, 5]
    moves = build_moves(holds, 1.0, 175.0, 0.0)
    assert moves[0].frm == 2 and moves[-1].to == 5
    assert all(6 not in (m.frm, m.to) for m in moves)


def test_two_start_holds_both_come_first():
    from analyze import order_hand_holds
    holds = [_hold(1, 600, "hand"), _hold(2, 800, "start"), _hold(3, 750, "start"),
             _hold(4, 200, "finish")]
    assert [h.id for h in order_hand_holds(holds)] == [2, 3, 1, 4]


def test_heic_library_photo_is_accepted(client, synthetic_wall):
    """iPhone photo-library uploads are often HEIC, which OpenCV can't decode."""
    pillow_heif = pytest.importorskip("pillow_heif")
    import io
    from PIL import Image
    pillow_heif.register_heif_opener()
    buf = io.BytesIO()
    Image.open(io.BytesIO(synthetic_wall)).save(buf, format="HEIF", quality=95)
    response = client.post(
        "/api/analyze", files={"image": ("IMG_0001.HEIC", buf.getvalue(), "image/heic")},
        data={"tap_x": 450 / 900, "tap_y": 1080 / 1200})
    assert response.status_code == 200
    assert len(response.json()["holds"]) == 7


def test_unreadable_upload_gets_clear_error(client):
    response = client.post("/api/analyze", files={"image": ("notes.txt", b"hello", "text/plain")},
                           data={"tap_x": 0.5, "tap_y": 0.5})
    assert response.status_code == 400
    assert "JPEG or PNG" in response.json()["detail"]


def test_preview_turns_heic_into_jpeg(client, synthetic_wall):
    pillow_heif = pytest.importorskip("pillow_heif")
    import io
    from PIL import Image
    pillow_heif.register_heif_opener()
    buf = io.BytesIO()
    Image.open(io.BytesIO(synthetic_wall)).save(buf, format="HEIF")
    response = client.post("/api/preview",
                           files={"image": ("IMG_0001.HEIC", buf.getvalue(), "image/heic")})
    assert response.status_code == 200
    assert response.headers["content-type"] == "image/jpeg"
    assert response.content[:2] == b"\xff\xd8"


def test_wall_style_buckets():
    from analyze import wall_style
    assert [wall_style(a) for a in (-10, 0, 30, 70)] == ["slab", "vertical", "overhang", "roof"]


def test_slab_advice_is_about_feet_not_pulling():
    from analyze import build_moves, pull_direction
    holds = [_hold(1, 900, "start"), _hold(2, 500, "finish")]
    holds[1].x = 200.0
    moves = build_moves(holds, 1.0, 175.0, -10.0)
    assert "feet" in moves[0].hint and "dynamic" not in moves[0].hint
    pull_direction(holds[0], 100.0, -10.0)
    assert "slab" in holds[0].pull_label and "press" in holds[0].pull_label


def test_scale_from_bolt_hole_grid():
    """A wall with T-nuts every 40 px (= 20 cm) should give 2 px/cm."""
    from scale import estimate_px_per_cm
    img = np.full((800, 600, 3), 215, np.uint8)
    for y in range(20, 800, 40):
        for x in range(20 + (20 if (y // 40) % 2 else 0), 600, 40):
            cv2.circle(img, (x, y), 4, (40, 40, 40), -1)
    est = estimate_px_per_cm(img)
    assert est is not None
    assert abs(est["px_per_cm"] - 2.0) < 0.15


def test_reaching_left_says_flag_and_warns_about_barn_door():
    from analyze import build_moves, Hold
    def h(i, x, y, role):
        return Hold(id=i, x=x, y=y, area=100.0, width_cm=10, elongation=1, angle_deg=0, kind="jug", role=role)
    holds = [h(1, 400, 900, "start"), h(2, 500, 900, "start"),   # hands side by side
             h(3, 200, 850, "finish")]                           # far to the left, same height
    (move,) = build_moves(holds, 1.0, 175.0, 0.0)
    assert move.hand == "left" and move.technique == "flag"
    assert "stand on your left foot" in move.balance.lower() and "flag your right leg" in move.balance
    assert "barn-door" in move.balance


def test_overhang_lateral_reach_uses_drop_knee():
    from analyze import build_moves, Hold
    def h(i, x, y, role):
        return Hold(id=i, x=x, y=y, area=100.0, width_cm=10, elongation=1, angle_deg=0, kind="jug", role=role)
    holds = [h(1, 400, 900, "start"), h(2, 500, 900, "start"), h(3, 750, 860, "finish")]
    (move,) = build_moves(holds, 1.0, 175.0, 35.0)
    assert move.hand == "right" and move.technique == "drop knee"
    assert "drop your left knee" in move.balance.lower()


def test_same_photo_gives_same_result(client, synthetic_wall):
    """Consistency: analysis is deterministic apart from elapsed time."""
    a = analyze_photo(client, synthetic_wall).json()
    b = analyze_photo(client, synthetic_wall).json()
    assert a.pop("timing_ms") >= 0
    assert b.pop("timing_ms") >= 0
    assert a == b


def test_large_photo_matches_its_resized_version(client, synthetic_wall):
    source = cv2.imdecode(np.frombuffer(synthetic_wall, np.uint8), cv2.IMREAD_COLOR)
    large = cv2.resize(source, (4000, 3000), interpolation=cv2.INTER_LINEAR)
    resized = cv2.resize(large, (1600, 1200), interpolation=cv2.INTER_AREA)
    large_upload = cv2.imencode(".png", large)[1].tobytes()
    resized_upload = cv2.imencode(".png", resized)[1].tobytes()

    large_response = analyze_photo(client, large_upload)
    resized_response = analyze_photo(client, resized_upload)
    assert large_response.status_code == resized_response.status_code == 200
    large_result, resized_result = large_response.json(), resized_response.json()
    assert (large_result["image_width"], large_result["image_height"]) == (1600, 1200)
    assert (large_result["original_image_width"], large_result["original_image_height"]) == (4000, 3000)
    assert len(large_result["holds"]) == len(resized_result["holds"]) == 7
    assert large_result["grade"] == resized_result["grade"]
    assert large_result["moves"] == resized_result["moves"]
    assert [hold["polygon"] for hold in large_result["holds"]] == [
        hold["polygon"] for hold in resized_result["holds"]
    ]
    for hold in large_result["holds"]:
        assert hold["original_polygon"] == [
            [round(x * 2.5), round(y * 2.5)] for x, y in hold["polygon"]
        ]
        assert hold["original_x"] == round(hold["x"] * 2.5, 1)
        assert hold["original_y"] == round(hold["y"] * 2.5, 1)

    edited = client.post("/api/reanalyze", files=upload(large_upload),
                         data={"holds": json.dumps(large_result["candidates"])})
    assert edited.status_code == 200
    assert edited.json()["candidates"] == large_result["candidates"]


def _h(i, x, y, width_cm, role="hand"):
    from analyze import Hold
    return Hold(id=i, x=x, y=y, area=100.0, width_cm=width_cm, elongation=1, angle_deg=0,
                kind="jug", role=role)


def test_small_low_holds_become_footholds():
    from analyze import infer_footholds
    holds = [_h(1, 300, 980, 5),    # tiny, low: foot
             _h(2, 420, 950, 6),    # tiny, low: foot
             _h(3, 350, 800, 18),   # big: hand
             _h(4, 380, 600, 4),    # tiny but high: foot (chip mid-route)
             _h(5, 400, 400, 15),   # hand
             _h(6, 380, 200, 20)]   # top: always a hand
    infer_footholds(holds, px_per_cm=1.0)
    assert [h.role for h in holds] == ["foot", "foot", "hand", "foot", "hand", "hand"]


def test_never_leaves_fewer_than_two_hand_holds():
    from analyze import infer_footholds
    holds = [_h(i, 300, 1000 - 100 * i, 4) for i in range(5)]
    infer_footholds(holds, px_per_cm=1.0)
    assert sum(h.role != "foot" for h in holds) >= 2
    assert min(holds, key=lambda h: h.y).role != "foot"


def test_flag_advice_names_the_foothold_on_the_reach_side():
    from analyze import build_moves
    holds = [_h(1, 400, 900, 15, "start"), _h(2, 500, 900, 15, "start"),
             _h(3, 200, 850, 15, "finish"),
             _h(4, 330, 1000, 5, "foot"),      # left of body, below: the one to stand on
             _h(5, 520, 1000, 5, "foot")]
    (move,) = build_moves(holds, 1.0, 175.0, 0.0)
    assert move.technique == "flag" and "foothold 4" in move.balance


def test_big_move_pushes_from_lowest_in_line_foothold():
    """Big vertical move: push foot is in line with hips and target; among aligned feet take the lowest."""
    from analyze import build_moves
    holds = [_h(1, 400, 1000, 15, "start"), _h(2, 460, 1000, 15, "start"),
             _h(3, 440, 850, 15, "finish"),          # 150 cm up: big move
             _h(4, 450, 1120, 5, "foot"),            # in line, higher
             _h(5, 455, 1150, 5, "foot"),            # in line, lowest -> chosen
             _h(6, 150, 1100, 5, "foot")]            # far off-line, hip-width away -> off foot
    (move,) = build_moves(holds, 1.0, 175.0, 0.0)
    assert move.push_foot == 5
    assert "push from foothold 5" in move.hint
    assert "other foot on foothold 6" in move.hint
    assert move.balance.startswith("shift your weight onto your")


def test_steep_foot_outside_hands_suggests_heel_hook():
    from analyze import build_moves
    holds = [_h(1, 400, 900, 15, "start"), _h(2, 460, 900, 15, "start"),
             _h(3, 450, 780, 15, "finish"),
             _h(4, 600, 920, 5, "foot")]             # beside the hands, outside them
    (move,) = build_moves(holds, 1.0, 175.0, 40.0)
    assert "heel hook" in move.hint and "foothold 4" in move.hint


def two_green_routes():
    img = np.full((1200, 900, 3), (200, 215, 225), np.uint8)
    for x in (650, 150):   # same color, two routes side by side
        for y in (1050, 850, 650, 450, 250):
            cv2.ellipse(img, (x + (y % 400) // 8, y), (40, 28), 0, 0, 360, (60, 170, 40), -1)
    return img


def test_start_and_finish_taps_pick_one_route(monkeypatch, tmp_path):
    monkeypatch.setenv("CLIMB_DETECTOR_WEIGHTS", str(tmp_path / "missing.pt"))
    img = two_green_routes()
    start, finish = (650 + 1050 % 400 // 8, 1050), (650 + 250 % 400 // 8, 250)
    plain = pipeline.analyze(img, start)
    assert len(plain["holds"]) == 10   # color alone takes both routes
    marked = pipeline.analyze(img, start, marks=[(*start, "start"), (*finish, "finish")])
    assert len(marked["holds"]) == 5 and all(h.x > 400 for h in marked["holds"])
    roles = {round(h.y): h.role for h in marked["holds"]}
    assert roles[1050] == "start" and roles[250] == "finish"


def test_marks_reach_the_api(client, monkeypatch, tmp_path):
    monkeypatch.setenv("CLIMB_DETECTOR_WEIGHTS", str(tmp_path / "missing.pt"))
    ok, jpg = cv2.imencode(".png", two_green_routes())
    marks = json.dumps([{"x": 681 / 900, "y": 1050 / 1200, "role": "start"},
                        {"x": 681 / 900, "y": 250 / 1200, "role": "finish"}])
    r = client.post("/api/analyze", files={"image": ("w.png", jpg.tobytes(), "image/png")},
                    data={"tap_x": 681 / 900, "tap_y": 1050 / 1200, "marks": marks})
    assert r.status_code == 200 and len(r.json()["holds"]) == 5
    bad = client.post("/api/analyze", files={"image": ("w.png", jpg.tobytes(), "image/png")},
                      data={"tap_x": 0.5, "tap_y": 0.5, "marks": '[{"x":2,"y":0,"role":"start"}]'})
    assert bad.status_code == 422


def volume_start_wall():
    img = two_green_routes()
    cv2.fillPoly(img, [np.array([[600, 1180], [760, 1100], [780, 1190]], np.int32)], (35, 35, 38))
    cv2.ellipse(img, (420, 600), (40, 28), 0, 0, 360, (40, 40, 200), -1)   # a red distractor
    return img


def test_start_on_black_volume_takes_color_from_finish(monkeypatch, tmp_path):
    monkeypatch.setenv("CLIMB_DETECTOR_WEIGHTS", str(tmp_path / "missing.pt"))
    img = volume_start_wall()
    volume, finish = (720, 1160), (681, 250)
    assert pipeline.is_achromatic(img, volume) and not pipeline.is_achromatic(img, finish)
    res = pipeline.analyze(img, volume, marks=[(*volume, "start"), (*finish, "finish")])
    assert res["holds"] and all(img[round(h.y), round(h.x), 1] > 150 for h in res["holds"])


def test_color_tap_sets_the_route_color(monkeypatch, tmp_path):
    monkeypatch.setenv("CLIMB_DETECTOR_WEIGHTS", str(tmp_path / "missing.pt"))
    img = volume_start_wall()
    res = pipeline.analyze(img, (720, 1160), marks=[(681, 650, "color")])
    assert len(res["holds"]) == 10 and all(img[round(h.y), round(h.x), 1] > 150 for h in res["holds"])


def test_stray_same_color_hold_beside_the_route_is_left_out(monkeypatch, tmp_path):
    """Chris's photo: a green hold of another route ~0.45 route-lengths to the side got included."""
    monkeypatch.setenv("CLIMB_DETECTOR_WEIGHTS", str(tmp_path / "missing.pt"))
    img = np.full((1200, 900, 3), (200, 215, 225), np.uint8)
    for y in (1050, 850, 650, 450, 250):
        cv2.ellipse(img, (680, y), (40, 28), 0, 0, 360, (60, 170, 40), -1)
    cv2.ellipse(img, (680 - 330, 900), (40, 28), 0, 0, 360, (60, 170, 40), -1)   # stray
    res = pipeline.analyze(img, (680, 1050), marks=[(680, 1050, "start"), (680, 250, "finish")])
    assert len(res["holds"]) == 5 and all(h.x > 500 for h in res["holds"])


def test_pull_override_wins_and_diagonal_holds_lean(client, synthetic_wall):
    from analyze import pull_direction
    h = _h(1, 100, 100, 20)
    h.elongation, h.angle_deg = 1.45, 45.0          # a slightly long hold, slanting down-right
    pull_direction(h, 300, 30)
    assert h.pull[0] < -0.2 and h.pull[1] > 0.5     # leans down-left, not straight down
    h.pull_override = "right"
    pull_direction(h, 300, 30)
    assert h.pull == (1.0, 0.0) and "your setting" in h.pull_label
    first = analyze_photo(client, synthetic_wall).json()
    edits = first["candidates"]
    target = next(e for e in edits if e["included"])
    target["pull_override"] = "up-left"
    again = client.post("/api/reanalyze", files=upload(synthetic_wall), data={"holds": json.dumps(edits)})
    hold = next(h for h in again.json()["holds"] if h["id"] == target["id"])
    assert hold["pull"][0] < 0 and hold["pull"][1] < 0


@pytest.mark.parametrize("ang", [-60, -45, -35, -25, 25, 45, 60, 80, 90])
@pytest.mark.parametrize("body_x", [100, 300])
def test_pull_arrows_never_point_up(ang, body_x):
    """A diagonal blue hold got an up-left arrow on Chris's overhang photo."""
    from analyze import describe, pull_direction
    m = np.zeros((400, 400), np.uint8)
    cv2.ellipse(m, (200, 200), (90, 35), ang, 0, 360, 255, -1)
    contour = cv2.findContours(m, cv2.RETR_EXTERNAL, cv2.CHAIN_APPROX_NONE)[0][0]
    hold = describe(contour, 2.0, 1)
    pull_direction(hold, body_x, 30)
    assert hold.pull[1] >= 0


def test_tiny_holds_next_to_big_ones_are_feet_even_with_a_bad_scale():
    """Chris's blue route: big volumes as hands, tiny screw-ons on the left were treated as hands."""
    from analyze import infer_footholds
    big = [_h(i, 300, y, 60) for i, y in ((1, 900), (2, 600), (3, 300), (4, 100))]
    for h in big:
        h.area = 20000.0
    tiny = [_h(5, 80, 650, 20), _h(6, 70, 700, 20)]   # 20 "cm" because the scale is off
    for h in tiny:
        h.area = 300.0
    holds = big + tiny
    infer_footholds(holds, px_per_cm=1.0)
    assert [h.role for h in tiny] == ["foot", "foot"]
    assert all(h.role == "hand" for h in big)


def test_small_edges_stay_crimps_small_round_specks_become_feet():
    from analyze import infer_footholds
    big = [_h(i, 300, y, 30) for i, y in ((1, 900), (2, 600), (3, 300), (4, 100))]
    for h in big:
        h.area, h.elongation = 8000.0, 1.3
    crimp, speck = _h(5, 250, 450, 7), _h(6, 260, 700, 5)
    crimp.area, crimp.elongation = 600.0, 3.0    # thin edge
    speck.area, speck.elongation = 300.0, 1.1    # round bump
    holds = big + [crimp, speck]
    infer_footholds(holds, px_per_cm=4.0)
    assert crimp.role == "hand" and speck.role == "foot"


def test_new_cue_rules_sloper_high_foot_opposition_and_establishing():
    from analyze import build_moves
    start = _h(1, 300, 900, 20, role="start")
    sloper = _h(2, 250, 700, 30)
    sloper.kind = "sloper / volume"
    side = _h(3, 330, 520, 15)
    side.pull = (1.0, 0.0)               # pulls right
    top = _h(4, 300, 300, 20, role="finish")
    feet = [_h(5, 360, 760, 5, role="foot"), _h(6, 200, 620, 5, role="foot")]
    moves = build_moves([start, sloper, side, top] + feet, px_per_cm=2.0, wingspan_cm=175, wall_angle=0)
    text = " | ".join(m.hint for m in moves)
    assert "before pulling on" in moves[0].hint
    assert "sits high under a sloper" in text
    assert "opposition" in text
