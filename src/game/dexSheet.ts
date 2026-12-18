// The Dex's thumbnails, all in one sprite sheet: one request when the Dex
// opens instead of one per box. Generated from the polygons directory by
// scripts/build-dex-sheet.mjs, which `npm run dev` and `npm run build` run
// first, so it always matches the art.

import type { CSSProperties } from 'react'
import sheet from '../data/dex-sheet.json'
import sheetUrl from '../resources/images/dex/sheet.webp'

const cellIndex = new Map(sheet.slugs.map((slug, i) => [slug, i]))

/**
 * Background styles that show `slug`'s cell of the sheet, scaled to fill a
 * square element. Null for a slug the sheet doesn't have (art added while
 * the dev server was running), so the caller can fall back to the PNG.
 */
export function dexSheetStyle(slug: string): CSSProperties | null {
  const i = cellIndex.get(slug)
  if (i === undefined) return null
  const { cols, rows } = sheet
  const col = i % cols
  const row = Math.floor(i / cols)
  // With the sheet scaled to cols × rows elements, position p% lines the
  // sheet's p% point up with the element's, so cell n of N sits at
  // n / (N - 1) × 100%.
  const at = (n: number, of: number) => (of > 1 ? (n / (of - 1)) * 100 : 0)
  return {
    backgroundImage: `url(${sheetUrl})`,
    backgroundSize: `${cols * 100}% ${rows * 100}%`,
    backgroundPosition: `${at(col, cols)}% ${at(row, rows)}%`,
    backgroundRepeat: 'no-repeat',
  }
}
