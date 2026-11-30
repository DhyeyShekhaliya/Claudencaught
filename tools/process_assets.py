"""Turn the raw files in Assets/ into game-ready sprites in public/assets/.
Run: python3 tools/process_assets.py
"""
from pathlib import Path
from PIL import Image, ImageDraw, ImageFilter, ImageOps
import numpy as np

ROOT = Path(__file__).resolve().parent.parent
SRC = ROOT / "Assets"
OUT = ROOT / "public" / "assets"
OUT.mkdir(parents=True, exist_ok=True)


def sticker_outline(mask: np.ndarray, px: int) -> np.ndarray:
    """Dilate a boolean mask by px pixels."""
    img = Image.fromarray((mask * 255).astype("uint8"))
    img = img.filter(ImageFilter.MaxFilter(px * 2 + 1))
    return np.array(img) > 127


# ---------- Claude critter (from claudecode.webp: clean pixel grid) ----------
src = Image.open(SRC / "character" / "claudecode.webp").convert("RGB")
a = np.array(src).astype(int)
orange = (a[..., 0] > 170) & (a[..., 1] > 90) & (a[..., 1] < 150) & (a[..., 2] < 120)
ys, xs = np.where(orange)
x0, x1, y0, y1 = xs.min(), xs.max() + 1, ys.min(), ys.max() + 1
unit = 56  # grid size of the source art
cols, rows = round((x1 - x0) / unit), round((y1 - y0) / unit)
grid = np.zeros((rows, cols), dtype="<U1")
for r in range(rows):
    for c in range(cols):
        cy, cx = int(y0 + (r + 0.5) * unit), int(x0 + (c + 0.5) * unit)
        grid[r, c] = "W" if orange[cy, cx] else "."
# eyes = dark cells with body on both sides in the same row
for r in range(rows):
    for c in range(cols):
        if grid[r, c] == "." and "W" in grid[r, :c] and "W" in grid[r, c + 1 :] and r < rows - 2:
            grid[r, c] = "K"
print("critter grid:\n" + "\n".join("".join(row) for row in grid))

CELL, PAD, BORDER = 6, 4, 4
W, H = cols * CELL + PAD * 2, rows * CELL + PAD * 2


def render_critter(eyes: str) -> tuple[Image.Image, Image.Image]:
    body = Image.new("RGBA", (W, H), (0, 0, 0, 0))
    d = ImageDraw.Draw(body)
    eye_cells = []
    for r in range(rows):
        for c in range(cols):
            box = (PAD + c * CELL, PAD + r * CELL, PAD + (c + 1) * CELL - 1, PAD + (r + 1) * CELL - 1)
            if grid[r, c] == "W":
                d.rectangle(box, fill=(255, 255, 255, 255))
            elif grid[r, c] == "K":
                eye_cells.append((r, c))
                d.rectangle(box, fill=(255, 255, 255, 255))  # fill then draw eye on top
    ink = (31, 30, 29, 255)
    # group eye cells by column -> left/right eye
    by_col = {}
    for r, c in eye_cells:
        by_col.setdefault(c, []).append(r)
    for i, (c, rs) in enumerate(sorted(by_col.items())):
        ex, ey = PAD + c * CELL, PAD + min(rs) * CELL
        eh = len(rs) * CELL
        if eyes == "open":
            d.rectangle((ex, ey, ex + CELL - 1, ey + eh - 1), fill=ink)
        else:  # squint  > <
            cx = ex + CELL // 2
            s = CELL
            pts = [(cx - s // 2 - 2, ey), (cx + s // 2 + 1, ey + eh // 2), (cx - s // 2 - 2, ey + eh)]
            if i == 1:
                pts = [(cx + s // 2 + 1, ey), (cx - s // 2 - 2, ey + eh // 2), (cx + s // 2 + 1, ey + eh)]
            d.line(pts, fill=ink, width=3)
    alpha = np.array(body)[..., 3] > 0
    outline = sticker_outline(alpha, BORDER)
    o = np.zeros((H, W, 4), dtype="uint8")
    o[outline] = (255, 255, 255, 255)
    # soft drop shadow baked into outline layer
    shadow = Image.fromarray(o).split()[3].filter(ImageFilter.GaussianBlur(2))
    sh = Image.new("RGBA", (W, H), (0, 0, 0, 0))
    sh.putalpha(shadow.point(lambda v: int(v * 0.35)))
    sh = ImageOps.expand(sh, border=0)
    out_layer = Image.new("RGBA", (W, H), (0, 0, 0, 0))
    out_layer.alpha_composite(sh, (0, 0))
    out_layer.alpha_composite(Image.fromarray(o))
    return body, out_layer


b, o = render_critter("open")
b.save(OUT / "avatar.png")
o.save(OUT / "avatar-outline.png")
b2, _ = render_critter("squint")
b2.save(OUT / "avatar-squint.png")
print("avatar", b.size)

# ---------- Jensen: chroma-key green, add pixel jeans + shoes ----------
j = Image.open(SRC / "character" / "jenson.jpeg").convert("RGB")
ja = np.array(j).astype(int)
r, g, bl = ja[..., 0], ja[..., 1], ja[..., 2]
green = (g > 110) & (g > r + 35) & (g > bl + 35)
# keep the glowing laser eyes (bright green inside the face): only key green connected to the border
from scipy import ndimage

lab, n = ndimage.label(green)
border_labels = set(np.unique(np.concatenate([lab[0], lab[-1], lab[:, 0], lab[:, -1]]))) - {0}
bg = np.isin(lab, list(border_labels))
bg = ndimage.binary_dilation(bg, iterations=1) & (green | (g > r + 15))
rgba = np.dstack([ja, np.where(bg, 0, 255)]).astype("uint8")
bust = Image.fromarray(rgba, "RGBA")
bust = bust.crop(bust.getbbox())
BW = 120
bust = bust.resize((BW, round(bust.height * BW / bust.width)), Image.LANCZOS)
legs_h = 54
canvas = Image.new("RGBA", (BW + 8, bust.height + legs_h), (0, 0, 0, 0))
d = ImageDraw.Draw(canvas)
jeans, shoe, white = (58, 63, 74, 255), (12, 12, 12, 255), (255, 255, 255, 255)
top = bust.height - 10
lx, rx, lw = BW // 2 - 36, BW // 2 + 8, 28
for x in (lx, rx):
    d.rectangle((x - 3, top, x + lw + 3, top + legs_h - 10), fill=white)  # sticker border
    d.rectangle((x, top, x + lw, top + legs_h - 14), fill=jeans)
    d.rectangle((x - 3, top + legs_h - 18, x + lw + 6, top + legs_h - 8), fill=shoe)
canvas.alpha_composite(bust, (4, 2))
# white sticker outline around the whole figure
m = np.array(canvas)[..., 3] > 40
ring = sticker_outline(m, 3)
ol = np.zeros((*m.shape, 4), dtype="uint8")
ol[ring] = (255, 255, 255, 255)
final = Image.fromarray(ol)
final.alpha_composite(canvas)
final.save(OUT / "jensen.png")
print("jensen", canvas.size)

# ---------- Lobby backdrop: heavily pixelated room photo (nobody identifiable) ----------
ph = Image.open(SRC / "class" / "WhatsApp Image 2026-11-30 at 16.35.54a.jpeg").convert("RGB")
small = ph.resize((48, 36), Image.BOX)
big = small.resize((1280, 960), Image.NEAREST)
big = Image.blend(big, Image.new("RGB", big.size, (14, 17, 28)), 0.55)
big.save(OUT / "lobby-bg.jpg", quality=82)
print("lobby-bg done")
