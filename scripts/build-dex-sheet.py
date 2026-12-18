"""Pack every polygon into one sprite sheet for the Dex's thumbnails.

The Dex used to load each released puzzle's full-size polygon PNG, one
request per box: 124 on the day this was written, one more every day, each
counted against Vercel's CDN request allowance. The sheet is a single
small file holding every puzzle's art, and each Dex box shows its own cell
of it (DexThumb in SideTabs.tsx), so opening the Dex costs one request.

It holds every polygon on disk, released or not. That gives away nothing
new: the bundle already lists every polygon's URL by answer slug. In
return the sheet only changes when art does, so players' browsers keep it
from one day to the next.

Run with: python3 scripts/build-dex-sheet.py

Re-run after adding or changing anything in src/resources/images/polygons/
(after trim-polygons.py, which changes the art's bounds). Writes:

  src/resources/images/dex/sheet.webp   the sheet
  src/data/dex-sheet.json               its grid and each slug's cell

Deterministic: the same polygons give byte-identical output.
"""

import json
import math
from pathlib import Path

from PIL import Image

ROOT = Path(__file__).resolve().parent.parent
POLYGONS = ROOT / "src/resources/images/polygons"
SHEET = ROOT / "src/resources/images/dex/sheet.webp"
MANIFEST = ROOT / "src/data/dex-sheet.json"

# A Dex box's art area is at most ~72 CSS px wide (a 24rem drawer, four
# columns), so 144px cells are sharp on 2x screens. 160 cost ~15% more
# bytes for a difference only 3x screens could show.
CELL = 144
# Transparent margin inside each cell, so a cell's neighbours never bleed
# into its edges when the browser scales the sheet.
PAD = 2
# Lossy colour, lossless alpha (WebP's default): ~1.1 MB for 376 cells,
# against ~3.5 MB lossless. Flat polygon fills hide the loss at this size.
QUALITY = 80


def main() -> None:
    slugs = sorted(p.stem for p in POLYGONS.glob("*.png"))
    cols = math.ceil(math.sqrt(len(slugs)))
    rows = math.ceil(len(slugs) / cols)
    sheet = Image.new("RGBA", (cols * CELL, rows * CELL), (0, 0, 0, 0))

    inner = CELL - 2 * PAD
    for i, slug in enumerate(slugs):
        art = Image.open(POLYGONS / f"{slug}.png").convert("RGBA")
        # Contain, centred: the same framing object-contain gave the PNG.
        scale = min(inner / art.width, inner / art.height)
        size = (max(1, round(art.width * scale)), max(1, round(art.height * scale)))
        art = art.resize(size, Image.LANCZOS)
        col, row = i % cols, i // cols
        x = col * CELL + (CELL - size[0]) // 2
        y = row * CELL + (CELL - size[1]) // 2
        sheet.alpha_composite(art, (x, y))

    SHEET.parent.mkdir(parents=True, exist_ok=True)
    sheet.save(SHEET, "WEBP", quality=QUALITY, method=6)
    MANIFEST.write_text(
        json.dumps({"cols": cols, "rows": rows, "slugs": slugs}, indent=2) + "\n"
    )
    print(
        f"{len(slugs)} polygons -> {SHEET.relative_to(ROOT)} "
        f"({cols}x{rows} cells of {CELL}px, {SHEET.stat().st_size // 1024} KB)"
    )


if __name__ == "__main__":
    main()
