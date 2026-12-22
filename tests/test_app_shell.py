"""The phone app: files are served from the root and the offline list is complete."""
import re
from pathlib import Path

from fastapi.testclient import TestClient

from server import app

STATIC = Path(__file__).parent.parent / "static"
client = TestClient(app)


def offline_files():
    listed = re.search(r"const FILES=\[(.*?)\];", (STATIC / "sw.js").read_text(encoding="utf-8"), re.S)[1]
    return re.findall(r"'([^']+)'", re.sub(r"//.*", "", listed))


def test_every_offline_file_is_served():
    # One missing file would stop the offline copy from installing at all.
    for name in offline_files():
        assert client.get("/" + name.removeprefix("./")).status_code == 200, name


def test_everything_the_page_loads_works_offline():
    page = (STATIC / "index.html").read_text(encoding="utf-8")
    loaded = set(re.findall(r'<(?:link|script)[^>]+(?:href|src)="([^"]+)"', page))
    assert loaded <= set(offline_files())


def test_training_works_offline():
    # app.js adds these with script tags, so the check above doesn't see them.
    files = {f"training/{p.name}" for p in (STATIC / "training").iterdir() if p.suffix in (".js", ".css")}
    assert files <= set(offline_files())


def test_api_still_wins_over_the_static_app():
    assert client.get("/api/health").json() == {"ok": True}
    assert client.get("/manifest.webmanifest").headers["content-type"].startswith("application/manifest+json")


def test_browsers_check_for_a_new_version():
    for path in ("/", "/app.js", "/sw.js", "/training/training.js"):
        assert client.get(path).headers["cache-control"] == "no-cache", path
    tag = client.get("/app.js").headers["etag"]
    assert client.get("/app.js", headers={"If-None-Match": tag}).status_code == 304
