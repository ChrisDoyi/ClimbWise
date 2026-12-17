"""Download a pinned ClimbInst subset and convert polygon annotations to YOLO."""

import argparse
from concurrent.futures import ThreadPoolExecutor
import json
from pathlib import Path, PurePosixPath
import random
from urllib.parse import quote
from urllib.request import urlopen


REPO = "ClimbVision/ClimbInst"
REVISION = "7a0b29a83e7db05caedcab68cbbc41bb28c29840"
HOST = "https://huggingface.co"


def read(url):
    for attempt in range(3):
        try:
            with urlopen(url, timeout=60) as response:
                return response.read()
        except OSError:
            if attempt == 2:
                raise


def files(directory, extensions):
    url = f"{HOST}/api/datasets/{REPO}/tree/{REVISION}/{directory}?limit=100"
    while url:
        with urlopen(url, timeout=60) as response:
            entries = json.load(response)
            links = response.headers.get("Link", "").split(",")
        for entry in entries:
            path = PurePosixPath(entry["path"])
            if (entry["type"] == "file" and str(path.parent) == directory
                    and path.suffix.lower() in extensions):
                yield path
        url = next((link.split(">")[0].strip()[1:] for link in links
                    if 'rel="next"' in link), None)
        if url and not url.startswith(f"{HOST}/api/datasets/{REPO}/tree/"):
            raise ValueError("Unexpected pagination URL")


def download(path):
    return read(f"{HOST}/datasets/{REPO}/resolve/{REVISION}/{quote(str(path))}")


def convert(output, split, image, annotation):
    data = json.loads(download(annotation))
    width, height = data["imageWidth"], data["imageHeight"]
    rows = []
    for shape in data["shapes"]:
        points = shape["points"]
        if shape["shape_type"] != "polygon" or len(set(map(tuple, points))) < 3:
            continue
        xy = [min(1.0, max(0.0, value / size))
              for x, y in points for value, size in ((x, width), (y, height))]
        rows.append("0 " + " ".join(f"{value:.6f}" for value in xy))
    image_path = output / "images" / split / image.name
    image_path.write_bytes(download(image))
    label_path = output / "labels" / split / f"{image.stem}.txt"
    label_path.write_text("\n".join(rows) + "\n" if rows else "", encoding="utf-8")


def main():
    parser = argparse.ArgumentParser(description=__doc__)
    parser.add_argument("--output", type=Path, default=Path("datasets/climbinst"))
    parser.add_argument("--train-limit", type=int, default=256, help="0 uses all images")
    parser.add_argument("--val-limit", type=int, default=64, help="0 uses all images")
    args = parser.parse_args()
    if args.train_limit < 0 or args.val_limit < 0:
        parser.error("Image limits must be nonnegative")
    output = args.output.resolve()
    output.mkdir(parents=True, exist_ok=True)
    if any(output.iterdir()):
        parser.error("Output directory must be empty")
    (output / "LICENSE").write_bytes(download("LICENSE"))
    rng = random.Random(42)
    with ThreadPoolExecutor(max_workers=12) as pool:
        for source, split, limit in (("train", "train", args.train_limit),
                                     ("validation", "val", args.val_limit),
                                     ("test", "test", 0)):
            images = list(files(f"{source}/images", {".jpg", ".jpeg", ".png", ".webp"}))
            annotations = {p.stem: p for p in files(f"{source}/annotations", {".json"})}
            images = sorted(p for p in images if p.stem in annotations)
            if not images:
                raise ValueError(f"No paired images in {source}")
            if limit and len(images) > limit:
                images = sorted(rng.sample(images, limit))
            for directory in ("images", "labels"):
                (output / directory / split).mkdir(parents=True)
            print(f"Downloading {len(images)} {split} images", flush=True)
            tasks = [pool.submit(convert, output, split, image, annotations[image.stem])
                     for image in images]
            for task in tasks:
                task.result()
    (output / "data.yaml").write_text(
        f"path: {json.dumps(output.as_posix(), ensure_ascii=False)}\n"
        "train: images/train\nval: images/val\ntest: images/test\nnames: {0: hold}\n",
        encoding="utf-8",
    )


if __name__ == "__main__":
    main()
