"""Génère les icônes PNG de l'app (python3 icons/make_icons.py, nécessite Pillow)."""
from pathlib import Path
from PIL import Image, ImageDraw

OUT = Path(__file__).parent
BG_TOP, BG_BOTTOM = (108, 108, 232), (79, 70, 200)


def icon(size, maskable=False):
    s = size * 4  # sur-échantillonnage pour des bords lisses
    img = Image.new("RGBA", (s, s), (0, 0, 0, 0))
    grad = Image.new("RGBA", (s, s))
    gd = ImageDraw.Draw(grad)
    for y in range(s):
        t = y / (s - 1)
        gd.line([(0, y), (s, y)], fill=tuple(int(a + (b - a) * t) for a, b in zip(BG_TOP, BG_BOTTOM)) + (255,))
    mask = Image.new("L", (s, s), 0)
    md = ImageDraw.Draw(mask)
    if maskable:
        md.rectangle([0, 0, s, s], fill=255)
    else:
        md.rounded_rectangle([0, 0, s - 1, s - 1], radius=int(s * 0.22), fill=255)
    img.paste(grad, (0, 0), mask)

    d = ImageDraw.Draw(img)
    k = 0.78 if maskable else 1.0  # zone de sécurité pour les icônes « maskable »
    c = s / 2

    def p(x, y):
        return (c + (x - 0.5) * s * k, c + (y - 0.5) * s * k)

    # anneau de progression
    r = 0.32 * s * k
    w = int(0.06 * s * k)
    box = [c - r, c - r, c + r, c + r]
    d.ellipse(box, outline=(255, 255, 255, 80), width=w)
    d.arc(box, start=-90, end=200, fill=(255, 255, 255, 255), width=w)
    # coche
    d.line([p(0.36, 0.52), p(0.46, 0.62), p(0.65, 0.41)], fill=(255, 255, 255, 255),
           width=int(0.075 * s * k), joint="curve")
    for pt in (p(0.36, 0.52), p(0.65, 0.41)):
        rr = 0.0375 * s * k
        d.ellipse([pt[0] - rr, pt[1] - rr, pt[0] + rr, pt[1] + rr], fill=(255, 255, 255, 255))
    return img.resize((size, size), Image.LANCZOS)


icon(192).save(OUT / "icon-192.png")
icon(512).save(OUT / "icon-512.png")
icon(512, maskable=True).save(OUT / "icon-maskable-512.png")
# iOS n'aime pas la transparence : fond plein
icon(180, maskable=True).convert("RGB").save(OUT / "apple-touch-icon.png")
print("Icônes générées.")
