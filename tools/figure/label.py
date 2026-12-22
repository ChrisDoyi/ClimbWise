"""Draw a shot's labels over its frames and encode the loop: label.py NAME FRAMES OUT.mp4 [--stills 0,30]

The words stand still; only the thin lines follow the muscles.
"""
import argparse
import json
import math
import os
import subprocess
import sys

from PIL import Image, ImageDraw, ImageFilter, ImageFont

HERE = os.path.dirname(os.path.abspath(__file__))
FONT = os.path.join(HERE, "..", "..", "static", "fonts", "archivo.woff2")
INK, SOFT = (255, 250, 252), (205, 192, 214)
COLOUR = {"main": (255, 104, 78), "help": (255, 184, 64), "stretch": (69, 211, 198)}
UP = 2                                # drawn large and shrunk, so thin lines stay smooth


def font(size, weight):
    f = ImageFont.truetype(FONT, size)
    f.set_variation_by_axes([weight, 100])
    return f


def ink(level, colour):
    return (*colour, round(255 * max(0, min(1, level))))


def level_of(levels, what):
    """`what` names a muscle on one side; its level may be given for both sides at once."""
    what = what[1] if isinstance(what, tuple) else what
    return levels[what if what in levels else what.rsplit(".", 1)[0]]


def draw(im, note, shot, level):
    w, h = im.width * UP, im.height * UP
    over = Image.new("RGBA", (w, h))
    d = ImageDraw.Draw(over)
    k = max(h / 800, w / 640)                                     # as large on a phone whichever way the picture lies
    big, small, tag = font(round(26 * k), 750), font(round(19.6 * k), 480), font(round(15.2 * k), 800)
    for (text, sub, what, side, y, kind), (x0, y0) in zip(shot["labels"], note["at"]):
        colour = COLOUR[kind]
        x0, y0 = x0 * w, y0 * h
        peak = (level_of(note["level"], what) - .93) / .05
        lines = sub.split("\n")
        wide = max(big.getlength(text), *(small.getlength(q) for q in lines))
        x = 26 * k if side == "l" else w - 26 * k - wide
        top = y * h
        d.text((x, top), text, font=big, fill=ink(level, INK))
        for i, q in enumerate(lines):
            d.text((x, top + (32 + 23 * i) * k), q, font=small, fill=ink(level, SOFT))
        edge = x + wide + 12 * k if side == "l" else x - 12 * k
        mid = top + 16 * k
        elbow = edge + (18 * k if side == "l" else -18 * k)
        edge = x + big.getlength(text) + 10 * k if side == "l" else edge
        d.line([(edge, mid), (elbow, mid), (x0, y0)], fill=ink(level * .9, colour), width=round(2.2 * k), joint="curve")
        if peak > 0:                                              # this muscle's hardest moment
            word, pad = "LONGEST" if kind == "stretch" else "HARDEST", 9 * k
            long = tag.getlength(word)
            left = x if side == "l" else w - 26 * k - long - 2 * pad
            d.rounded_rectangle([left, top - 28 * k, left + long + 2 * pad, top - 5 * k], 11 * k, fill=ink(level * peak, colour))
            d.text((left + pad, top - 16.5 * k), word, font=tag, fill=ink(level * peak, (36, 14, 34)), anchor="lm")
            halo = 11 * k
            d.ellipse([x0 - halo, y0 - halo, x0 + halo, y0 + halo], outline=ink(level * peak, INK), width=round(2.5 * k))
        r = 5.5 * k
        d.ellipse([x0 - r, y0 - r, x0 + r, y0 + r], fill=ink(level, colour), outline=ink(level, (30, 16, 40)), width=round(1.5 * k))
    if "bend" in note and shot.get("angle"):                      # once the camera has come round to the side
        text, sub, tx, ty, (start, end) = shot["angle"]
        level *= max(0, min(1, (note["t"] - start) / (end - start)))
        (ax, ay), (bx, by), (cx, cy) = ((p[0] * w, p[1] * h) for p in note["bend"]["at"])
        a, c = math.degrees(math.atan2(ay - by, ax - bx)), math.degrees(math.atan2(cy - by, cx - bx))
        if (c - a) % 360 > 180:
            a, c = c, a
        r = 44 * k
        d.arc([bx - r, by - r, bx + r, by + r], a, a + (c - a) % 360, fill=ink(level, INK), width=round(3 * k))
        d.text((tx * w, ty * h), text, font=big, fill=ink(level, INK))
        d.text((tx * w, ty * h + 32 * k), sub, font=small, fill=ink(level, SOFT))
    im, over = im.convert("RGBA"), over.resize(im.size, Image.LANCZOS)
    soft = over.getchannel("A").resize((im.width // 4, im.height // 4), Image.BILINEAR).filter(ImageFilter.GaussianBlur(2.2)).resize(im.size, Image.BILINEAR)
    shade = Image.new("RGBA", im.size, (24, 12, 34, 0))           # a soft shade, so words stay readable over the figure
    shade.putalpha(soft.point(lambda a: min(190, a * 2)))
    im.alpha_composite(shade)
    im.alpha_composite(over)
    return im.convert("RGB")


if __name__ == "__main__":
    a = argparse.ArgumentParser()
    a.add_argument("name")
    a.add_argument("frames")
    a.add_argument("out")
    a.add_argument("--stills")
    o = a.parse_args()
    sys.path.insert(0, HERE)
    from shots import SHOTS
    Q = SHOTS[o.name]
    play = Q.order()
    shot = {"labels": Q.labels, "angle": getattr(Q, "angle_text", None)}
    same = {}
    if not o.stills:
        with open(f"{o.frames}/same.json") as f:
            same = json.load(f)
    names = o.stills.split(",") if o.stills else sorted(set(same.values()))
    made = os.path.join(o.frames, "labelled")
    os.makedirs(made, exist_ok=True)
    for n in names:
        with open(f"{o.frames}/{n}.json") as f:
            note = json.load(f)
        draw(Image.open(f"{o.frames}/{n}.jpg"), note, shot, 1).save(f"{made}/{n}.jpg", quality=96, subsampling=0)
    if not o.stills:
        with open(f"{made}/play.txt", "w") as f:
            f.writelines(f"file '{same[f"{i:04d}{'d' * back}"]}.jpg'\nduration {1 / Q.fps}\n" for i, back in play)
        subprocess.run(["ffmpeg", "-v", "error", "-y", "-f", "concat", "-i", f"{made}/play.txt", "-vf", f"fps={Q.fps},format=yuv420p", "-c:v", "libx264", "-profile:v", "high",
                        "-crf", "22", "-preset", "slow", "-movflags", "+faststart", "-an", o.out], check=True)
        print(o.out, os.path.getsize(o.out) // 1000, "KB")
