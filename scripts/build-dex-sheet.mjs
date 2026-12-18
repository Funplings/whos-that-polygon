// Packs every polygon into one sprite sheet for the Dex's thumbnails.
//
// The Dex used to load each released puzzle's full-size polygon PNG, one
// request per box: 124 on the day this was written, one more every day, each
// counted against Vercel's CDN request allowance. The sheet is a single
// small file holding every puzzle's art, and each Dex box shows its own cell
// of it (DexThumb in SideTabs.tsx), so opening the Dex costs one request.
//
// Runs automatically before `npm run dev` and `npm run build` (so on every
// Vercel deploy): the sheet is build output, never committed, and can't go
// stale. Run it by hand only to look at the result:
//
//   node scripts/build-dex-sheet.mjs
//
// Writes, both gitignored:
//
//   src/resources/images/dex/sheet.webp   the sheet
//   src/data/dex-sheet.json               its grid and each slug's cell
//
// It holds every polygon on disk, released or not. That gives away nothing
// new: the bundle already lists every polygon's URL by answer slug. In return
// the sheet only changes when art does, so its hashed filename stays the same
// and players' browsers keep it from one day to the next.
//
// Deterministic: the same polygons give byte-identical output.

import { mkdirSync, readdirSync, statSync, writeFileSync } from 'node:fs'
import { dirname, join, relative } from 'node:path'
import { fileURLToPath } from 'node:url'
import sharp from 'sharp'

const ROOT = join(dirname(fileURLToPath(import.meta.url)), '..')
const POLYGONS = join(ROOT, 'src/resources/images/polygons')
const SHEET = join(ROOT, 'src/resources/images/dex/sheet.webp')
const MANIFEST = join(ROOT, 'src/data/dex-sheet.json')

// A Dex box's art area is at most ~72 CSS px wide (a 24rem drawer, four
// columns), so 144px cells are sharp on 2x screens. 160 cost ~15% more bytes
// for a difference only 3x screens could show.
const CELL = 144
// Transparent margin inside each cell, so a cell's neighbours never bleed
// into its edges when the browser scales the sheet.
const PAD = 2
// Lossy colour, lossless alpha (WebP's default): ~1.1 MB for 376 cells,
// against ~3.5 MB lossless. Flat polygon fills hide the loss at this size.
const QUALITY = 80
// Encoder effort: 4 takes ~2 s; 6 saves ~40 KB but takes ~27 s, too long to
// sit in front of every `npm run dev`.
const EFFORT = 4

const slugs = readdirSync(POLYGONS)
  .filter((f) => f.endsWith('.png'))
  .map((f) => f.slice(0, -'.png'.length))
  .sort()
const cols = Math.ceil(Math.sqrt(slugs.length))
const rows = Math.ceil(slugs.length / cols)
const inner = CELL - 2 * PAD
const clear = { r: 0, g: 0, b: 0, alpha: 0 }

// Contain, centred: the same framing object-contain gave the PNG.
const cells = await Promise.all(
  slugs.map(async (slug, i) => ({
    input: await sharp(join(POLYGONS, `${slug}.png`))
      .resize(inner, inner, { fit: 'contain', background: clear })
      .png()
      .toBuffer(),
    left: (i % cols) * CELL + PAD,
    top: Math.floor(i / cols) * CELL + PAD,
  })),
)

const sheet = await sharp({
  create: { width: cols * CELL, height: rows * CELL, channels: 4, background: clear },
})
  .composite(cells)
  .webp({ quality: QUALITY, effort: EFFORT })
  .toBuffer()

mkdirSync(dirname(SHEET), { recursive: true })
writeFileSync(SHEET, sheet)
writeFileSync(MANIFEST, JSON.stringify({ cols, rows, slugs }, null, 2) + '\n')

console.log(
  `dex sheet: ${slugs.length} polygons -> ${relative(ROOT, SHEET)} ` +
    `(${cols}x${rows} cells of ${CELL}px, ${Math.round(statSync(SHEET).size / 1024)} KB)`,
)
