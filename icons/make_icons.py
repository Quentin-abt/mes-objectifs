"""Génère les icônes PNG de l'app (python3 icons/make_icons.py, nécessite Pillow).
Style sobre : fond quasi noir, coche blanche fine, trait d'accent vert profond."""
from pathlib import Path
from PIL import Image, ImageDraw

OUT = Path(__file__).parent
BG = (15, 16, 19, 255)
WHITE = (233, 234, 236, 255)
ACCENT = (63, 158, 120, 255)


def icon(size, maskable=False):
    s = size * 4  # sur-échantillonnage pour des bords lisses
    img = Image.new("RGBA", (s, s), (0, 0, 0, 0))
    d = ImageDraw.Draw(img)
    if maskable:
        d.rectangle([0, 0, s, s], fill=BG)
    else:
        d.rounded_rectangle([0, 0, s - 1, s - 1], radius=int(s * 0.2), fill=BG)
    k = 0.72 if maskable else 1.0  # zone de sécurité pour les icônes « maskable »
    c = s / 2

    def p(x, y):
        return (c + (x - 0.5) * s * k, c + (y - 0.5) * s * k)

    w = int(0.055 * s * k)
    # trait d'accent (barre de progression)
    d.rounded_rectangle([*p(0.27, 0.72), *p(0.73, 0.72 + 0.045)], radius=int(w / 2), fill=(40, 42, 47, 255))
    d.rounded_rectangle([*p(0.27, 0.72), *p(0.58, 0.72 + 0.045)], radius=int(w / 2), fill=ACCENT)
    # coche
    d.line([p(0.30, 0.45), p(0.43, 0.58), p(0.70, 0.31)], fill=WHITE, width=w, joint="curve")
    for pt in (p(0.30, 0.45), p(0.70, 0.31)):
        r = w / 2
        d.ellipse([pt[0] - r, pt[1] - r, pt[0] + r, pt[1] + r], fill=WHITE)
    return img.resize((size, size), Image.LANCZOS)


icon(192).save(OUT / "icon-192.png")
icon(512).save(OUT / "icon-512.png")
icon(512, maskable=True).save(OUT / "icon-maskable-512.png")
icon(180, maskable=True).convert("RGB").save(OUT / "apple-touch-icon.png")
print("Icônes générées.")
