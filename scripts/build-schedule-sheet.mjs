// Writes the puzzle schedule out as a spreadsheet (exports/puzzle-schedule.xlsx
// by default, or the path given as the first argument): one row per day, with
// the date, the Pokémon, a thumbnail of its puzzle art, and an empty
// Commentary column for notes.
//
//   node scripts/build-schedule-sheet.mjs [out.xlsx]
//
// Re-running over an existing file keeps its commentary. Notes are matched to
// rows by the Pokémon's name (display names are unique in pokemon.json), not
// by row or date, so they follow a Pokémon if the schedule is reshuffled. Notes for a Pokémon no longer scheduled are listed
// on a second sheet, so nothing is lost silently.
//
// Days come from src/data/puzzles.json exactly as puzzle.ts reads them: slugs
// with no polygon on disk are skipped (shifting later days), and only the
// written-out schedule is listed, not the cycle that repeats after it.

import { existsSync, mkdirSync, readFileSync, readdirSync } from 'node:fs'
import { dirname, join, resolve } from 'node:path'
import { fileURLToPath } from 'node:url'
import ExcelJS from 'exceljs'
import sharp from 'sharp'

const root = join(dirname(fileURLToPath(import.meta.url)), '..')
const polygonsDir = join(root, 'src/resources/images/polygons')
const out = resolve(process.argv[2] ?? join(root, 'exports/puzzle-schedule.xlsx'))

const THUMB_PX = 96
const ROW_HEIGHT_PT = 78 // a little over THUMB_PX at 96 dpi (72pt per inch)
const COMMENTARY = 'Commentary'
const POKEMON = 'Pokémon'

const schedule = JSON.parse(readFileSync(join(root, 'src/data/puzzles.json'), 'utf8'))
const pokemon = JSON.parse(readFileSync(join(root, 'src/data/pokemon.json'), 'utf8'))
const bySlug = new Map(pokemon.map((p) => [p.name, p]))
const nameOf = (slug) => bySlug.get(slug)?.displayName ?? `${slug} (not in pokemon.json!)`
const art = new Set(
  readdirSync(polygonsDir)
    .filter((f) => f.endsWith('.png'))
    .map((f) => f.slice(0, -4)),
)

const dropped = schedule.order.filter((slug) => !art.has(slug))
const order = schedule.order.filter((slug) => art.has(slug))

// Calendar arithmetic in UTC, so no local DST shift can move a day.
const [sy, sm, sd] = schedule.startDate.split('-').map(Number)
const dayDate = (index) => new Date(Date.UTC(sy, sm - 1, sd + index))

// Commentary already written, keyed by Pokémon name.
const kept = new Map()
if (existsSync(out)) {
  const old = new ExcelJS.Workbook()
  await old.xlsx.readFile(out)
  for (const sheet of old.worksheets) {
    const header = sheet.getRow(1).values
    const nameCol = header.indexOf(POKEMON)
    const noteCol = header.indexOf(COMMENTARY)
    if (nameCol < 1 || noteCol < 1) continue
    sheet.eachRow((row, n) => {
      if (n === 1) return
      const name = String(row.getCell(nameCol).text ?? '').trim()
      const note = row.getCell(noteCol).text?.trim()
      if (!name || !note) return
      kept.set(name, kept.has(name) ? `${kept.get(name)}\n${note}` : note)
    })
  }
}

const book = new ExcelJS.Workbook()
const sheet = book.addWorksheet('Schedule', {
  views: [{ state: 'frozen', ySplit: 1 }],
})
sheet.columns = [
  { header: 'Date', key: 'date', width: 12, style: { numFmt: 'm/d/yyyy' } },
  { header: POKEMON, key: 'name', width: 28 },
  { header: 'Puzzle', key: 'image', width: 15 },
  { header: COMMENTARY, key: 'commentary', width: 70 },
]
const header = sheet.getRow(1)
header.font = { bold: true }
header.alignment = { vertical: 'middle' }
header.height = 20

const imageCol = sheet.getColumn('image').number - 1 // zero-based for anchors
for (const [index, slug] of order.entries()) {
  const name = nameOf(slug)
  const row = sheet.addRow({
    date: dayDate(index),
    name,
    commentary: kept.get(name) ?? '',
  })
  kept.delete(name)
  row.height = ROW_HEIGHT_PT
  row.alignment = { vertical: 'middle' }
  row.getCell('commentary').alignment = { vertical: 'middle', wrapText: true }

  const thumb = await sharp(join(polygonsDir, `${slug}.png`))
    .resize(THUMB_PX, THUMB_PX, { fit: 'contain', background: { r: 0, g: 0, b: 0, alpha: 0 } })
    .png()
    .toBuffer()
  const image = book.addImage({ buffer: thumb, extension: 'png' })
  sheet.addImage(image, {
    tl: { col: imageCol + 0.08, row: row.number - 1 + 0.04 },
    ext: { width: THUMB_PX, height: THUMB_PX },
    editAs: 'oneCell',
  })
}

if (kept.size) {
  const orphans = book.addWorksheet('Unscheduled notes')
  orphans.columns = [
    { header: POKEMON, key: 'name', width: 28 },
    { header: COMMENTARY, key: 'commentary', width: 70 },
  ]
  orphans.getRow(1).font = { bold: true }
  for (const [name, commentary] of kept) orphans.addRow({ name, commentary })
}

mkdirSync(dirname(out), { recursive: true })
await book.xlsx.writeFile(out)

const last = dayDate(order.length - 1).toISOString().slice(0, 10)
console.log(`Wrote ${order.length} days (${schedule.startDate} to ${last}) to ${out}`)
if (dropped.length) console.warn(`Skipped, no polygon art: ${dropped.join(', ')}`)
if (kept.size) console.warn(`${kept.size} note(s) for unscheduled Pokémon moved to "Unscheduled notes"`)
