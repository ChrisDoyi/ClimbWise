"""FastAPI server: upload a wall photo, tap a hold, get analysis back.

Run:  uvicorn server:app --host 0.0.0.0 --port 8000
Then open http://<your-computer-ip>:8000 on your phone (same Wi-Fi).
"""
from __future__ import annotations

import base64
import logging
import mimetypes
from dataclasses import asdict
from time import perf_counter
from typing import Annotated, Literal

import cv2
import numpy as np
from fastapi import FastAPI, File, Form, UploadFile, HTTPException
from fastapi.responses import JSONResponse, Response
from fastapi.staticfiles import StaticFiles
from pydantic import BaseModel, Field, TypeAdapter, ValidationError

import attempt
from collections import OrderedDict
from analyze import MAX_PHOTO_SIDE, analyze, reanalyze, to_json

app = FastAPI(title="Climb Analyzer")
log = logging.getLogger("climb")


@app.exception_handler(Exception)
async def unexpected_error(request, exc):
    """Unexpected errors come back as JSON with the reason, so the UI can show it."""
    log.exception("Unhandled error on %s", request.url.path)
    return JSONResponse(status_code=500, content={
        "detail": f"Server error: {type(exc).__name__}: {exc}"[:300] + " (full details in the server terminal)"})


mimetypes.add_type("application/manifest+json", ".webmanifest")
mimetypes.add_type("font/woff2", ".woff2")


@app.get("/api/health")
def api_health():
    """Lets the app say when the computer can't be reached."""
    return {"ok": True}


@app.post("/api/analyze")
def api_analyze(
    image: UploadFile = File(...),
    tap_x: float = Form(..., ge=0, le=1), tap_y: float = Form(..., ge=0, le=1),
    wall_angle: float = Form(0, allow_inf_nan=False),
    height_cm: float = Form(175, gt=0, allow_inf_nan=False),
    ape_cm: float = Form(0, allow_inf_nan=False),
    route_height_m: float = Form(0.0, ge=0, allow_inf_nan=False),
    tolerance: float = Form(1.0, gt=0, allow_inf_nan=False),
    foot_frac: float = Form(0.0, ge=0, le=1),
    marks: str = Form("", description='JSON [{"x":0..1,"y":0..1,"role":"start"|"finish"|"color"}]'),
):
    started_at = perf_counter()
    img = read_image(image)
    validate_wingspan(height_cm, ape_cm)
    h, w = img.shape[:2]
    res = analyze(img, (int(tap_x * w), int(tap_y * h)), wall_angle, height_cm, ape_cm,
                  route_height_m, tolerance, foot_frac, marks=parse_marks(marks, w, h))
    out = response(res, original_size=(w, h))
    out["timing_ms"] = round((perf_counter() - started_at) * 1000, 2)
    return out


Pixel = Annotated[int, Field(strict=True, ge=0, lt=MAX_PHOTO_SIDE)]


class HoldEdit(BaseModel):
    id: Annotated[int, Field(strict=True, gt=0)]
    role: Literal["hand", "start", "finish", "foot"] = "hand"
    polygon: Annotated[list[tuple[Pixel, Pixel]], Field(min_length=3, max_length=20_000)]
    included: bool = True
    pull_override: Literal["down", "up", "left", "right", "down-left", "down-right",
                           "up-left", "up-right"] | None = None


hold_edits = TypeAdapter(Annotated[list[HoldEdit], Field(max_length=1000)])


@app.post("/api/preview")
def api_preview(image: UploadFile = File(...)):
    """JPEG copy of an upload, for photos the browser can't display itself (e.g. HEIC in Chrome)."""
    ok, jpg = cv2.imencode(".jpg", read_image(image), [cv2.IMWRITE_JPEG_QUALITY, 85])
    return Response(jpg.tobytes(), media_type="image/jpeg")


@app.post("/api/reanalyze")
def api_reanalyze(
    image: UploadFile = File(...),
    holds: str = Form(..., description="JSON array of hold IDs, roles and pixel polygons"),
    wall_angle: float = Form(0, allow_inf_nan=False),
    height_cm: float = Form(175, gt=0, allow_inf_nan=False),
    ape_cm: float = Form(0, allow_inf_nan=False),
    route_height_m: float = Form(0.0, ge=0, allow_inf_nan=False),
):
    validate_wingspan(height_cm, ape_cm)
    try:
        edits = hold_edits.validate_json(holds)
    except ValidationError as exc:
        raise HTTPException(422, "Invalid hold edit list") from exc
    if len({edit.id for edit in edits}) != len(edits):
        raise HTTPException(422, "Hold IDs must be unique")
    img = read_image(image)
    try:
        res = reanalyze(img, [edit.model_dump() for edit in edits],
                        wall_angle, height_cm, ape_cm, route_height_m)
    except ValueError as exc:
        raise HTTPException(422, str(exc)) from exc
    h, w = img.shape[:2]
    return response(res, original_size=(w, h))


MAX_VIDEO_BYTES = 200 * 1024 * 1024


def _save_video(video: UploadFile, folder: str) -> tuple[str, str]:
    """Save the upload; returns (path, sha256 of its bytes)."""
    import hashlib
    import os
    path = os.path.join(folder, "clip" + (os.path.splitext(video.filename or "")[1][:5] or ".mp4"))
    size, digest = 0, hashlib.sha256()
    with open(path, "wb") as out:
        while chunk := video.file.read(1 << 20):
            size += len(chunk)
            if size > MAX_VIDEO_BYTES:
                raise HTTPException(413, "Video is too big (max 200 MB). Trim it to the attempt.")
            digest.update(chunk)
            out.write(chunk)
    return path, digest.hexdigest()


# The phone uploads the same clip twice: once for the wall view to tap on, then with the taps.
# Keep the alignment from the first call (times, homographies, wall image: a few MB, not the
# frames) so the second call only has to run pose.
_views: "OrderedDict[str, tuple]" = OrderedDict()
VIEW_CACHE = 4


@app.post("/api/attempt/frame")
def api_attempt_frame(video: UploadFile = File(...)):
    """A steady, climber-free view of the wall from the clip, as JPEG, to tap the route on."""
    import tempfile
    with tempfile.TemporaryDirectory() as folder:
        try:
            path, key = _save_video(video, folder)
            _, times, homs, frame = attempt.reference_view(path)
            _views[key] = (times, homs, frame)
            _views.move_to_end(key)
            while len(_views) > VIEW_CACHE:
                _views.popitem(last=False)
        except ValueError as exc:
            raise HTTPException(400, str(exc)) from exc
    ok, jpg = cv2.imencode(".jpg", frame, [cv2.IMWRITE_JPEG_QUALITY, 85])
    return Response(jpg.tobytes(), media_type="image/jpeg")


@app.post("/api/attempt")
def api_attempt(
    video: UploadFile = File(...),
    tap_x: float = Form(..., ge=0, le=1), tap_y: float = Form(..., ge=0, le=1),
    wall_angle: float = Form(0, allow_inf_nan=False),
    height_cm: float = Form(175, gt=0, allow_inf_nan=False),
    ape_cm: float = Form(0, allow_inf_nan=False),
    route_height_m: float = Form(0.0, ge=0, allow_inf_nan=False),
    marks: str = Form("", description='JSON [{"x":0..1,"y":0..1,"role":"start"|"finish"|"color"}]'),
):
    """Check a video of an attempt against the route: which holds you used, one mistake, one drill."""
    import tempfile
    validate_wingspan(height_cm, ape_cm)
    with tempfile.TemporaryDirectory() as folder:
        try:
            path, key = _save_video(video, folder)
            res = attempt.check_attempt(path, (tap_x, tap_y), wall_angle,
                                        height_cm, ape_cm, route_height_m, pose_fn=attempt.run_pose,
                                        marks=parse_marks(marks, 1, 1, scaled=False),
                                        view=_views.get(key))
        except ValueError as exc:
            raise HTTPException(400, str(exc)) from exc
        except RuntimeError as exc:
            raise HTTPException(503, str(exc)) from exc
    out = response(res["route"])
    _, jpg = cv2.imencode(".jpg", res["image"], [cv2.IMWRITE_JPEG_QUALITY, 85])
    out["annotated"] = "data:image/jpeg;base64," + base64.b64encode(jpg.tobytes()).decode()
    out["verdict"] = res["verdict"]
    out["contacts"] = [asdict(c) for c in res["contacts"]]
    out["frames"], out["frames_with_pose"] = res["frames"], res["frames_with_pose"]
    out["camera_moved"] = res["camera_moved"]
    return out


class Mark(BaseModel):
    x: float = Field(ge=0, le=1)
    y: float = Field(ge=0, le=1)
    role: Literal["start", "finish", "color"]


mark_list = TypeAdapter(Annotated[list[Mark], Field(max_length=8)])


def parse_marks(raw: str, w: int, h: int, scaled: bool = True):
    """Start/finish taps from the UI. Pixels when `scaled`, else left as 0..1 fractions."""
    if not raw:
        return None
    try:
        marks = mark_list.validate_json(raw)
    except ValidationError as exc:
        raise HTTPException(422, "Invalid start/finish taps") from exc
    if scaled:
        return [(int(m.x * w), int(m.y * h), m.role) for m in marks]
    return [(m.x, m.y, m.role) for m in marks]


@app.post("/api/compare")
def api_compare(payload: dict):
    """Compare two attempt verdicts move by move: {"before": verdict, "after": verdict}."""
    before, after = payload.get("before"), payload.get("after")
    if not isinstance(before, dict) or not isinstance(after, dict):
        raise HTTPException(422, 'Send {"before": <verdict>, "after": <verdict>} from /api/attempt')
    return attempt.compare_attempts(before, after)


def validate_wingspan(height_cm: float, ape_cm: float):
    if not 0 < height_cm + ape_cm < float("inf"):
        raise HTTPException(422, "Wingspan must be positive and finite")


def read_image(image: UploadFile) -> np.ndarray:
    raw = image.file.read()
    data = np.frombuffer(raw, np.uint8)
    img = cv2.imdecode(data, cv2.IMREAD_COLOR) if data.size else None
    if img is None and raw:
        img = _decode_heic(raw)
    if img is None:
        raise HTTPException(400, "Could not read image. Use a JPEG or PNG photo "
                                 "(iPhone HEIC needs: pip install pillow-heif).")
    return img


def _decode_heic(raw: bytes) -> np.ndarray | None:
    """iPhone library photos are often HEIC, which OpenCV can't read."""
    try:
        import io
        from PIL import Image, ImageOps
        from pillow_heif import register_heif_opener
    except ImportError:
        return None
    register_heif_opener()
    try:
        with Image.open(io.BytesIO(raw)) as im:
            rgb = ImageOps.exif_transpose(im).convert("RGB")
    except Exception:
        return None
    return cv2.cvtColor(np.asarray(rgb), cv2.COLOR_RGB2BGR)


def response(res: dict, *, original_size: tuple[int, int] | None = None) -> dict:
    _, jpg = cv2.imencode(".jpg", res["image"], [cv2.IMWRITE_JPEG_QUALITY, 85])
    out = to_json(res)
    out["annotated"] = "data:image/jpeg;base64," + base64.b64encode(jpg.tobytes()).decode()
    out["image_width"], out["image_height"] = res["image"].shape[1], res["image"].shape[0]
    if original_size is not None:
        width, height = original_size
        out["original_image_width"], out["original_image_height"] = original_size
        scale_x, scale_y = width / out["image_width"], height / out["image_height"]
        for hold in out["holds"]:
            hold["original_x"] = round(hold["x"] * scale_x, 1)
            hold["original_y"] = round(hold["y"] * scale_y, 1)
        for key in ("holds", "candidates"):
            out[key] = [
                dict(hold, original_polygon=[
                    [round(x * scale_x), round(y * scale_y)] for x, y in hold["polygon"]
                ])
                for hold in out[key]
            ]
    return out


# The app itself, at the root so its service worker covers every page. Last, so /api wins.
class AppFiles(StaticFiles):
    """Without a Cache-Control header browsers may keep showing an old page after an update.
    no-cache still lets them store files, but they check for a newer one (a cheap 304) every time."""

    def file_response(self, *args, **kwargs):
        response = super().file_response(*args, **kwargs)
        response.headers["Cache-Control"] = "no-cache"
        return response


app.mount("/", AppFiles(directory="static", html=True), name="app")
