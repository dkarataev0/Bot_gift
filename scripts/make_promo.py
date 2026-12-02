#!/usr/bin/env python3
"""
Store graphics for Yandex Games, composed from the game's own pixel-art sprites
(no gameplay screenshots, no rounded corners — moderation rules 5.6 / 8.3.3).

Outputs (public/assets/promo is NOT shipped in the zip; see scripts/pack-yandex.mjs):
  store/icon_512.png              512x512   (required)
  store/cover_800x470_{ru,en}.png 800x470   (required)
  store/hero_1560x520_{ru,en}.png 1560x520  (optional hero cover)
  store/banner_1920x1080_{ru,en}.png        (promo banner)

Requires: Pillow, fonttools, brotli (pip install fonttools brotli).
Run after `npm run assets`:  python3 scripts/make_promo.py
"""
import json
import math
import os
import random
import tempfile

from PIL import Image, ImageDraw, ImageFilter, ImageFont

ROOT = os.path.dirname(os.path.dirname(os.path.abspath(__file__)))
ATLAS = os.path.join(ROOT, "public", "assets", "atlas")
OUT = os.path.join(ROOT, "store")
os.makedirs(OUT, exist_ok=True)
rnd = random.Random(7)


def load_atlas(name):
    im = Image.open(os.path.join(ATLAS, name + ".png")).convert("RGBA")
    meta = json.load(open(os.path.join(ATLAS, name + ".json")))
    return im, meta["frames"]


MAIN, MAINF = load_atlas("main")


def frame(name, atlas=(MAIN, MAINF)):
    im, fr = atlas
    f = fr[name]["frame"]
    return im.crop((f["x"], f["y"], f["x"] + f["w"], f["y"] + f["h"]))


def up(img, k):
    return img.resize((int(img.width * k), int(img.height * k)), Image.NEAREST)


def fonts():
    from fontTools.ttLib import TTFont
    tmp = tempfile.mkdtemp()
    paths = {}
    for f in ("latin", "cyrillic"):
        t = TTFont(os.path.join(ROOT, "public", "assets", "fonts", f"pixelify-sans-{f}-700-normal.woff2"))
        t.flavor = None
        p = os.path.join(tmp, f + ".ttf")
        t.save(p)
        paths[f] = p
    return paths


FONTS = fonts()


def draw_text(img, xy, text, size, fill=(255, 224, 102), stroke=(5, 7, 14), sw=None, anchor="mm"):
    """Pixelify Sans; picks the cyrillic or latin subset per character."""
    sw = sw if sw is not None else max(3, size // 9)
    lat = ImageFont.truetype(FONTS["latin"], size)
    cyr = ImageFont.truetype(FONTS["cyrillic"], size)
    pick = lambda ch: cyr if "Ѐ" <= ch <= "ӿ" else lat
    widths = [pick(ch).getlength(ch) for ch in text]
    total = sum(widths)
    x, y = xy
    if anchor == "mm":
        x -= total / 2
    d = ImageDraw.Draw(img)
    # drop shadow
    cx = x
    for ch, w in zip(text, widths):
        d.text((cx + sw, y + sw), ch, font=pick(ch), fill=(0, 0, 0), anchor="lm", stroke_width=sw, stroke_fill=(0, 0, 0))
        cx += w
    cx = x
    for ch, w in zip(text, widths):
        d.text((cx, y), ch, font=pick(ch), fill=fill, anchor="lm", stroke_width=sw, stroke_fill=stroke)
        cx += w
    return total


def backdrop(w, h, loc=0):
    """Industrial backdrop from the location background, upscaled and cropped."""
    at = load_atlas(f"loc{loc}")
    bg = frame("bg", at)
    k = max(w / bg.width, h / bg.height)
    big = up(bg, math.ceil(k))
    x = (big.width - w) // 2
    y = int((big.height - h) * 0.25)
    img = big.crop((x, y, x + w, y + h)).convert("RGBA")
    # vignette + glow
    v = Image.new("RGBA", (w, h), (0, 0, 0, 0))
    vd = ImageDraw.Draw(v)
    for i in range(40):
        a = int(150 * (i / 40) ** 2)
        vd.rectangle((i * w / 80, i * h / 80, w - i * w / 80, h - i * h / 80), outline=None)
    glow = Image.new("RGBA", (w, h), (0, 0, 0, 0))
    gd = ImageDraw.Draw(glow)
    gd.ellipse((w * 0.15, h * 0.05, w * 0.85, h * 1.1), fill=(255, 200, 80, 60))
    glow = glow.filter(ImageFilter.GaussianBlur(min(w, h) / 6))
    img = Image.alpha_composite(img, glow)
    dark = Image.new("RGBA", (w, h), (5, 8, 20, 90))
    return Image.alpha_composite(img, dark)


def paste(img, spr, cx, cy, k, rot=0):
    s = up(spr, k)
    if rot:
        s = s.rotate(rot, resample=Image.NEAREST, expand=True)
    img.alpha_composite(s, (int(cx - s.width / 2), int(cy - s.height / 2)))


def sparkle(img, n, area, k):
    x0, y0, x1, y1 = area
    st = frame("fx_star")
    for _ in range(n):
        paste(img, st, rnd.uniform(x0, x1), rnd.uniform(y0, y1), k * rnd.choice([1, 1, 2]))


def scene(img, w, h, k, cx, top, loc=0):
    """Generator + cascade of platforms + coins, scaled by k (game px per native px)."""
    gen = frame("gen", load_atlas(f"loc{loc}"))
    paste(img, gen, cx, top + gen.height * k / 2, k)
    for (gx, gy, f) in ((-0.72, 0.25, "gear_l"), (0.72, 0.25, "gear_l"), (-0.45, 0.85, "gear_m"), (0.45, 0.85, "gear_m")):
        paste(img, frame(f), cx + gx * gen.width * k, top + gy * gen.height * k, k)
    plats = [(0, 1.55, 7, -10), (-0.75, 2.35, 4, 10), (0.75, 2.35, 8, -10), (-1.5, 3.1, 1, 15), (1.5, 3.1, 5, -15)]
    for (px, py, t, a) in plats:
        paste(img, frame(f"plat_{t}"), cx + px * gen.width * k * 0.55, top + py * gen.height * k, k, rot=a)
    coins = [(0.05, 1.15, 3), (-0.4, 1.9, 7), (0.5, 1.95, 9), (-1.1, 2.7, 5), (1.15, 2.75, 12), (-0.15, 2.6, 14), (1.8, 3.5, 4), (-1.85, 3.45, 10)]
    for (px, py, tier) in coins:
        paste(img, frame(f"coin_{tier}"), cx + px * gen.width * k * 0.55, top + py * gen.height * k, k / 2, rot=rnd.randint(-30, 30))


def dollar_coin(n=34):
    """Hi-res pixel gold coin with a $ sign (icon only)."""
    img = Image.new("RGBA", (n, n), (0, 0, 0, 0))
    px = img.load()
    c = n / 2
    R = n / 2 - 0.5
    ramp = [(120, 60, 10), (190, 110, 20), (242, 179, 24), (255, 214, 90), (255, 244, 190)]
    for y in range(n):
        for x in range(n):
            dx, dy = x + 0.5 - c, y + 0.5 - c
            d = math.hypot(dx, dy)
            if d > R:
                continue
            light = (-dx - dy) / (R * 1.41)
            if d > R - 1.2:
                col = (13, 15, 26)
            elif d > R - 4:
                col = ramp[max(0, min(4, 2 + (light > 0.25) + (light > 0.6) - (light < -0.2) - (light < -0.6)))]
            elif d > R - 5.2:
                col = ramp[1] if light > -0.3 else ramp[0]
            else:
                col = ramp[2 + (light > 0.45) - (light < -0.45)]
            px[x, y] = col + (255,)
    glyph = ["...##...", ".######.", "##.##.##", "##.##...", ".######.", "...##.##", "##.##.##", ".######.", "...##..."]
    gx, gy = int(c - 4), int(c - 4.5)
    for j, row in enumerate(glyph):
        for i, ch in enumerate(row):
            if ch == "#":
                px[gx + i + 1, gy + j + 1] = ramp[0] + (255,)
    for j, row in enumerate(glyph):
        for i, ch in enumerate(row):
            if ch == "#":
                px[gx + i, gy + j] = ramp[4] + (255,)
    for (x, y) in ((8, 6), (7, 7), (9, 6), (6, 8)):
        px[x, y] = (255, 255, 255, 255)
    return img


def icon():
    w = h = 512
    img = backdrop(w, h, 2)
    # big coin
    coin = dollar_coin()
    glow = Image.new("RGBA", (w, h), (0, 0, 0, 0))
    ImageDraw.Draw(glow).ellipse((90, 60, 422, 392), fill=(255, 210, 80, 150))
    img = Image.alpha_composite(img, glow.filter(ImageFilter.GaussianBlur(40)))
    paste(img, frame("plat_7"), 256, 420, 6, rot=-8)
    paste(img, coin, 256, 225, 9)  # 34 * 9 = 306 px
    for (x, y, t) in ((92, 110, 7), (430, 140, 9), (420, 330, 5), (90, 330, 12)):
        paste(img, frame(f"coin_{t}"), x, y, 2.2)
    sparkle(img, 10, (40, 40, 470, 470), 3)
    for (x, y, r) in ((150, 440, 20), (360, 455, -15)):
        paste(img, frame("fx_cashstack"), x, y, 6, rot=r)
    img.convert("RGB").save(os.path.join(OUT, "icon_512.png"))
    # favicon / in-game boot icon
    up(frame("coin_3"), 1.6).save(os.path.join(ROOT, "public", "assets", "icon-64.png"))


def cover(w, h, lang, name, loc=5, k=None):
    img = backdrop(w, h, loc)
    k = k or h / 150
    scene(img, w, h, k, w * 0.74, h * 0.1, loc)
    sparkle(img, 16, (0, 0, w, h), max(2, k / 2))
    lines = ["Монетная", "фабрика"] if lang == "ru" else ["Coin", "Factory"]
    size = int(h * 0.17)
    lat = ImageFont.truetype(FONTS["latin"], size)
    widest = max(sum(lat.getlength(ch) for ch in ln) for ln in lines) * 1.1
    if widest > w * 0.5:
        size = int(size * (w * 0.5) / widest)
    cx = w * 0.27
    y0 = h * 0.24
    for i, ln in enumerate(lines):
        draw_text(img, (cx, y0 + i * size * 1.08), ln, size, fill=(255, 224, 102))
    draw_text(img, (cx, y0 + 2 * size * 1.08 + size * 0.05), "IDLE BOUNCE", int(size * 0.55), fill=(125, 255, 154))
    paste(img, frame("fx_cashstack"), w * 0.12, h * 0.8, k * 0.8, rot=12)
    paste(img, frame("coin_8"), w * 0.47, h * 0.82, k * 0.5)
    paste(img, frame("coin_13"), w * 0.2, h * 0.84, k * 0.45)
    img.convert("RGB").save(os.path.join(OUT, f"{name}_{lang}.png"))


def main():
    icon()
    for lang in ("ru", "en"):
        cover(800, 470, lang, "cover_800x470", loc=5)
        cover(1560, 520, lang, "hero_1560x520", loc=6, k=4.2)
        cover(1920, 1080, lang, "banner_1920x1080", loc=7)
    print("promo images written to", OUT)


if __name__ == "__main__":
    main()
