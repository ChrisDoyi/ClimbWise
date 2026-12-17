import json
from pathlib import Path
import runpy

import cv2
from fastapi.testclient import TestClient
import numpy as np
import pytest

import analyze as pipeline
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
    assert data["annotated"].startswith("data:image/jpeg;base64,")
    assert {"grade", "low", "high", "score", "why"} <= data["grade"].keys()
    assert len(data["holds"]) == len(data["candidates"]) == 7
    assert len(data["moves"]) == 6
    assert data["image_width"] == 900
    assert data["image_height"] == 1200
    assert all(len(hold["polygon"]) >= 3 for hold in data["holds"])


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
    assert [(move["frm"], move["to"]) for move in data["moves"]] == [
        (1, 4), (4, 5), (5, 6), (6, 7),
    ]
    assert data["grade"]["score"] != original["grade"]["score"]
    assert next(hold for hold in data["candidates"] if hold["id"] == 3)["included"] is False
