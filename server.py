"""FastAPI server: upload a wall photo, tap a hold, get analysis back.

Run:  uvicorn server:app --host 0.0.0.0 --port 8000
Then open http://<your-computer-ip>:8000 on your phone (same Wi-Fi).
"""
import base64

import cv2
import numpy as np
from fastapi import FastAPI, File, Form, UploadFile, HTTPException
from fastapi.responses import FileResponse
from fastapi.staticfiles import StaticFiles

from analyze import analyze, to_json

app = FastAPI(title="Climb Analyzer")
app.mount("/static", StaticFiles(directory="static"), name="static")


@app.get("/")
def index():
    return FileResponse("static/index.html")


@app.post("/api/analyze")
async def api_analyze(
    image: UploadFile = File(...),
    tap_x: float = Form(...), tap_y: float = Form(...),   # 0..1, relative to image
    wall_angle: float = Form(0), height_cm: float = Form(175),
    ape_cm: float = Form(0), route_height_m: float = Form(4.0),
    tolerance: float = Form(1.0), foot_frac: float = Form(0.0),
):
    data = np.frombuffer(await image.read(), np.uint8)
    img = cv2.imdecode(data, cv2.IMREAD_COLOR)
    if img is None:
        raise HTTPException(400, "Could not read image")
    h, w = img.shape[:2]
    res = analyze(img, (int(tap_x * w), int(tap_y * h)), wall_angle, height_cm, ape_cm,
                  route_height_m, tolerance, foot_frac)
    ok, png = cv2.imencode(".jpg", res["image"], [cv2.IMWRITE_JPEG_QUALITY, 85])
    out = to_json(res)
    out["annotated"] = "data:image/jpeg;base64," + base64.b64encode(png.tobytes()).decode()
    return out
