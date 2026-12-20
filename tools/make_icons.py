#!/usr/bin/env python3
"""Generate PNG icons for the PWA manifest (Pillow)."""
from pathlib import Path
from PIL import Image, ImageDraw

OUT = Path(__file__).resolve().parent.parent / "assets"
CREAM = (247, 239, 230)
ROSE = (226, 58, 94)
GOLD = (240, 189, 69)
GOLD_HI = (255, 233, 168)


def make(size: int) -> Image.Image:
    img = Image.new("RGBA", (size, size), (0, 0, 0, 0))
    d = ImageDraw.Draw(img)
    r = int(size * 0.22)
    d.rounded_rectangle([0, 0, size - 1, size - 1], radius=r, fill=CREAM)
    pad = int(size * 0.16)
    d.ellipse([pad, pad, size - pad, size - pad], fill=ROSE)
    # diamond
    cx = size / 2
    top = size * 0.27
    mid = size * 0.42
    bot = size * 0.76
    hw = size * 0.17
    d.polygon([(cx, top), (cx + hw, mid), (cx, bot), (cx - hw, mid)], fill=GOLD)
    d.polygon([(cx, top), (cx + hw, mid), (cx, mid + size * 0.02)], fill=GOLD_HI)
    d.line([(cx - hw, mid), (cx + hw, mid)], fill=(255, 255, 255), width=max(2, int(size * 0.012)))
    d.line([(cx - hw * 0.45, mid), (cx, top), (cx + hw * 0.45, mid)], fill=(255, 255, 255), width=max(2, int(size * 0.010)))
    return img


if __name__ == "__main__":
    for s in (180, 512):
        make(s).save(OUT / f"icon-{s}.png")
        print(OUT / f"icon-{s}.png")
