import { useMemo, useState } from 'react'
import { POLYGONS } from '../game/polygons'
import { dexSheetStyle } from '../game/dexSheet'
import { normalizeName, officialArtUrl, pokemonBySlug } from '../game/pokemon'
import { loadResult } from '../lib/storage'
import type { Puzzle } from '../game/types'
import helpIcon from '../resources/images/assets/Help.svg'
import dexIcon from '../resources/images/assets/Dex.svg'
import calendarIcon from '../resources/images/assets/Calendar.svg'
import numberIcon from '../resources/images/assets/Number.svg'
import exitIcon from '../resources/images/assets/Exit.svg'
import logo from '../resources/images/assets/Logo.svg'
import threeShapes from '../resources/images/assets/Three Shapes.svg'

export type PanelView = 'help' | 'dex'

interface Props {
  open: PanelView | null
  onOpen: (view: PanelView | null) => void
  /** Released puzzles, oldest first. */
  puzzles: Puzzle[]
  onSelectDate: (dateISO: string) => void
  /** Pulses the pokeball tab (shake + sparkle) when a result lands in the Dex. */
  notify: boolean
  /** Leaves out the pokeball tab (the birthday level isn't a Dex day). */
  hideDex?: boolean
}

/**
 * The left-edge tab drawer. The ? and pokeball tabs are attached to the right
 * edge of a sliding panel: closed, the panel sits off-screen with only the
 * tabs poking out; open, panel and tabs slide right together, so the tabs stay
 * visible (and tappable to close) beside the open drawer — the behaviour in
 * the design mockups.
 */
export function SideTabs({
  open,
  onOpen,
  puzzles,
  onSelectDate,
  notify,
  hideDex = false,
}: Props) {
  // The drawer keeps showing its last content while sliding shut, instead of
  // flashing empty mid-animation.
  const [lastView, setLastView] = useState<PanelView>('help')
  const view = open ?? lastView

  function toggle(target: PanelView) {
    if (open === target) {
      onOpen(null)
    } else {
      setLastView(target)
      onOpen(target)
    }
  }

  return (
    <>
      {/* Dimmed backdrop; tapping it closes the drawer. */}
      <div
        aria-hidden
        onClick={() => onOpen(null)}
        className={`fixed inset-0 z-40 bg-black/50 transition-opacity duration-300 ${
          open ? 'opacity-100' : 'pointer-events-none opacity-0'
        }`}
      />
      <div
        className={`pointer-events-none fixed inset-y-0 left-0 z-50 flex transition-transform duration-300 ${
          open ? 'translate-x-0' : '-translate-x-[calc(100%-3rem)]'
        }`}
      >
        {/* z-10 keeps the panel above the edge tabs' hidden extensions, so
            they slide out from underneath it rather than lying on top. */}
        <div className="pointer-events-auto relative z-10 h-full w-[min(85vw,24rem)]">
          {view === 'help' ? (
            <HelpPanel onClose={() => onOpen(null)} />
          ) : (
            <DexPanel
              puzzles={puzzles}
              onSelectDate={(d) => {
                onSelectDate(d)
                onOpen(null)
              }}
              onClose={() => onOpen(null)}
            />
          )}
        </div>
        {/* The edge tabs, riding on the panel's right side. They start
            below the answer bar, guesses and clue toggle (a fixed-height
            stack, ~20rem with the header), beside the starburst's top
            corner, which leaves that space free. */}
        <div className="pointer-events-auto flex w-12 flex-col gap-2 pt-[21rem]">
          <button
            type="button"
            onClick={() => toggle('help')}
            aria-label="How to play"
            aria-expanded={open === 'help'}
            // A third of the tab hides under the panel/screen edge (w-16 with
            // -ml-4), so the hover slide reveals more tab instead of opening
            // a gap behind it — it reads as pulled out, not detached. pl-4
            // recentres the icon in the visible portion.
            className="flex h-14 w-16 -ml-4 items-center justify-center rounded-r-2xl bg-white pl-4 shadow-[3px_3px_0_0_var(--color-ink)] transition-transform duration-100 hover:translate-x-1 active:translate-x-0"
          >
            <img src={helpIcon} alt="" className="h-6 w-6" />
          </button>
          {!hideDex && (
            <button
              type="button"
              onClick={() => toggle('dex')}
              aria-label="Open the Dex"
              aria-expanded={open === 'dex'}
              className="relative flex h-14 w-16 -ml-4 items-center justify-center rounded-r-2xl bg-coral pl-4 shadow-[3px_3px_0_0_var(--color-ink)] transition-transform duration-100 hover:translate-x-1 active:translate-x-0"
            >
              <img
                src={dexIcon}
                alt=""
                className={`h-6 w-6 ${notify ? 'dex-shake' : ''}`}
              />
              {notify && (
                <span
                  aria-hidden
                  className="sparkle-pop absolute -top-1.5 -right-1.5 text-lg text-gold"
                >
                  ✦
                </span>
              )}
            </button>
          )}
        </div>
      </div>
    </>
  )
}

function HelpPanel({ onClose }: { onClose: () => void }) {
  return (
    // Sized (fonts, image heights, margins) so the whole panel fits a phone
    // screen without scrolling — overflow-y-auto is the safety net for very
    // short viewports, not the expected state.
    <div className="flex h-full flex-col overflow-y-auto bg-paper p-5 pt-10 text-ink">
      {/* Logo and heading share one header row to save a stack of height. */}
      <div className="flex items-center justify-center gap-3">
        <img
          src={logo}
          alt=""
          aria-hidden
          className="logo-outline h-11 w-auto"
        />
        <h2 className="text-lg">How to Play</h2>
      </div>
      <div className="mt-3 space-y-2.5 text-xs leading-relaxed">
        <p>
          Guess the Pokemon!
          <br />
          Every Pokemon is made with exactly three shapes.
        </p>
        <img
          src={threeShapes}
          alt="Three shapes combining into a Pokémon"
          className="mx-auto w-full max-w-44"
        />
        <p>Each guess reveals more info.</p>
        {/* Puzzle #1's Togepi through the clue stages, ending on the reveal.
            The stage filters mirror PuzzleImage's. */}
        <div className="flex items-center justify-between gap-1">
          <img
            src={POLYGONS.togepi}
            alt="Togepi as a shadow"
            style={{ filter: 'brightness(0) invert(0.125)' }}
            className="h-12 min-w-0 flex-1 object-contain"
          />
          <img
            src={POLYGONS.togepi}
            alt="Togepi in black and white"
            style={{ filter: 'grayscale(1)' }}
            className="h-12 min-w-0 flex-1 object-contain"
          />
          <img
            src={POLYGONS.togepi}
            alt="Togepi in full color"
            className="h-12 min-w-0 flex-1 object-contain"
          />
          <img
            src={officialArtUrl('togepi') ?? undefined}
            alt="Togepi, official art"
            className="h-12 min-w-0 flex-1 object-contain"
          />
        </div>
        <p>Most alternate forms are included.</p>
        <div className="flex items-center justify-between gap-1">
          <img
            src={officialArtUrl('charizard-mega-y') ?? undefined}
            alt="Mega Charizard Y"
            className="h-14 min-w-0 flex-1 object-contain"
          />
          <img
            src={officialArtUrl('raichu-alola') ?? undefined}
            alt="Alolan Raichu"
            className="h-14 min-w-0 flex-1 object-contain"
          />
          <img
            src={officialArtUrl('floette-eternal') ?? undefined}
            alt="Eternal Flower Floette"
            className="h-14 min-w-0 flex-1 object-contain"
          />
        </div>
        <p>Come back for a new handmade puzzle every day!</p>
      </div>
      <button
        onClick={onClose}
        className="gb-btn mt-4 w-full bg-gold py-2 text-ink hover:bg-amber-300"
      >
        ▶ Let’s go!
      </button>
      {/* mt-auto pins the credits to the drawer's bottom edge. The legal line
          lives here rather than on the main game view. */}
      <footer className="mt-auto pt-4 text-right text-[0.6rem] leading-relaxed text-ink/60">
        inspired by{' '}
        <a
          href="https://www.youtube.com/watch?v=T-JPM3ieKv4"
          target="_blank"
          rel="noopener noreferrer"
          className="text-maroon underline hover:text-ink"
        >
          this video
        </a>{' '}
        and{' '}
        <a
          href="https://x.com/kishinates/status/2054958277788885329?s=20"
          target="_blank"
          rel="noopener noreferrer"
          className="text-maroon underline hover:text-ink"
        >
          this post
        </a>
        <p className="mt-1 text-[0.5rem] leading-tight text-ink/45">
          This project is an unofficial derivative work based on Pokémon.
          Official sprites belong to <span className="glyph-pixel">©</span>{' '}
          Nintendo/Creatures Inc./GAME FREAK Inc.
        </p>
      </footer>
    </div>
  )
}

type DexView = 'calendar' | 'number'

// Ink silhouette, not crushed black — invert(0.125) lifts 0 to the palette's
// #202020.
const SILHOUETTE = 'brightness(0) invert(0.125)'

/**
 * A Dex box's art, drawn from the shared sprite sheet (game/dexSheet) so the
 * whole Dex costs one image request. A square, centred in the box: each cell
 * holds its polygon contained and centred, as object-contain did the PNG.
 *
 * pointer-events-none: the silhouette filter is cosmetic, so no image context
 * menu (open-in-new-tab showed the answer in full colour). A background has
 * none anyway; the fallback <img> needs it.
 */
function DexThumb({ slug, silhouette }: { slug: string; silhouette: boolean }) {
  const filter = silhouette ? SILHOUETTE : undefined
  const cell = dexSheetStyle(slug)
  if (!cell) {
    // Art newer than the sheet: the PNG still works, at one request each.
    return (
      <img
        src={POLYGONS[slug]}
        alt=""
        loading="lazy"
        style={{ filter }}
        className="pointer-events-none h-full w-full object-contain select-none"
      />
    )
  }
  // The square is the largest that fits the box's padding area. Sized off
  // that area (a size container) rather than off the box, so it takes no
  // part in sizing the box: with h-full and aspect-square, Safari sized the
  // box from the thumb and the thumb from the box, and both came out tall.
  return (
    <span
      aria-hidden
      className="pointer-events-none absolute inset-1.5 flex items-center justify-center select-none [container-type:size]"
    >
      <span
        style={{ ...cell, filter }}
        className="block aspect-square w-[min(100cqw,100cqh)]"
      />
    </span>
  )
}

/**
 * The small always-on label along a Dex box's bottom edge: the box's date in
 * calendar view, the species' dex number in number view. It sits below the
 * box on the drawer background, so the art never shares space with it.
 */
function CellLabel({
  kind,
  children,
}: {
  kind: 'date' | 'number'
  children: React.ReactNode
}) {
  return (
    <span
      aria-hidden
      // Sized against the cell (a size container), as large as the content
      // fits the box width, capped at 0.7rem — the pixel font is too wide for
      // one fixed size to survive every panel width without colliding with
      // the neighbouring columns. M/D/YY dates (up to 7 chars) need a tighter
      // curve than dex numbers (up to 5).
      className={`mt-1 block text-center leading-none whitespace-nowrap text-maroon ${
        kind === 'date'
          ? 'text-[min(0.7rem,10cqw)]'
          : 'text-[min(0.7rem,19cqw)]'
      }`}
    >
      {children}
    </span>
  )
}

interface DexCell {
  slug: string
  /** The released puzzle this slug appeared as. */
  puzzle: Puzzle
  /** National Dex number, for the number-view captions. */
  id: number | null
}

function DexPanel({
  puzzles,
  onSelectDate,
  onClose,
}: {
  puzzles: Puzzle[]
  onSelectDate: (dateISO: string) => void
  onClose: () => void
}) {
  const [view, setView] = useState<DexView>('calendar')
  // Filters the dex-number view by name or number. Kept across view switches
  // so flipping to the calendar and back doesn't lose it.
  const [query, setQuery] = useState('')

  // A slug can in principle recur in the schedule; the Dex box points at its
  // first appearance.
  const releasedBySlug = useMemo(() => {
    const map = new Map<string, Puzzle>()
    for (const p of puzzles) {
      if (!map.has(p.answer)) map.set(p.answer, p)
    }
    return map
  }, [puzzles])

  const cells: DexCell[] = useMemo(() => {
    if (view === 'calendar') {
      // Released puzzles in schedule order — no unreleased tail, so the user
      // never scrolls through hundreds of empty boxes after today.
      return puzzles.map((p) => ({
        slug: p.answer,
        puzzle: p,
        id: pokemonBySlug(p.answer)?.id ?? null,
      }))
    }
    // Dex-number view: only the Pokémon the player has finished (won or
    // lost — the answer was revealed either way), in National Dex order.
    // It's the trophy shelf; the calendar view is where the backlog lives.
    return [...releasedBySlug.values()]
      .filter((p) => {
        const status = loadResult(p.date)?.status
        return status === 'won' || status === 'lost'
      })
      .map((p) => ({
        slug: p.answer,
        puzzle: p,
        id: pokemonBySlug(p.answer)?.id ?? null,
      }))
      .sort(
        (a, b) =>
          (a.id ?? Number.MAX_SAFE_INTEGER) - (b.id ?? Number.MAX_SAFE_INTEGER) ||
          a.slug.localeCompare(b.slug),
      )
  }, [view, puzzles, releasedBySlug])

  // "#25" / "25" match by dex number (as a prefix, so typing narrows
  // progressively); anything else matches the display name, normalised the
  // same way as the guess search (accents, punctuation, ♀/♂).
  const shownCells = useMemo(() => {
    if (view !== 'number') return cells
    const raw = query.trim().replace(/^#/, '')
    if (!raw) return cells
    if (/^\d+$/.test(raw)) {
      return cells.filter(({ id }) => id !== null && String(id).startsWith(raw))
    }
    const q = normalizeName(raw)
    return cells.filter(({ slug }) =>
      normalizeName(pokemonBySlug(slug)?.displayName ?? slug).includes(q),
    )
  }, [view, cells, query])

  // Folder tabs rise slightly on hover and sit back down while pressed. Like
  // the edge tabs, their bottom 12px (h-14 with -mb-3) hides under the grid
  // area, so the rise reveals more tab instead of opening a gap — they pull
  // out of the drawer rather than detaching from it. pb-3 keeps the icon
  // centred in the visible portion.
  const tabBase =
    'flex h-14 w-13 -mb-3 items-center justify-center rounded-t-xl pb-3 shadow-[3px_3px_0_0_var(--color-ink)] transition-[background-color,transform] duration-100 hover:-translate-y-1 active:translate-y-0'

  return (
    <div
      className="relative flex h-full flex-col bg-coral"
      role="dialog"
      aria-label="Dex"
    >
      {/* Folder-tab toolbar: the selected sort's tab shares the grid's colour
          so it reads as the open drawer of the two. */}
      <div className="flex items-end gap-1.5 bg-black/25 px-3 pt-12">
        <button
          type="button"
          onClick={() => setView('calendar')}
          aria-label="Sort by calendar date"
          aria-pressed={view === 'calendar'}
          className={`${tabBase} ${view === 'calendar' ? 'bg-coral' : 'bg-paper'}`}
        >
          {/* Thin ink outline via four 1px drop-shadows: the calendar glyph is
              partly white and vanished into the unselected paper tab. */}
          <img
            src={calendarIcon}
            alt=""
            className="h-5 [filter:drop-shadow(1px_0_0_var(--color-ink))_drop-shadow(-1px_0_0_var(--color-ink))_drop-shadow(0_1px_0_var(--color-ink))_drop-shadow(0_-1px_0_var(--color-ink))]"
          />
        </button>
        <button
          type="button"
          onClick={() => setView('number')}
          aria-label="Sort by Pokédex number"
          aria-pressed={view === 'number'}
          className={`${tabBase} ${view === 'number' ? 'bg-coral' : 'bg-paper'}`}
        >
          <img src={numberIcon} alt="" className="h-5" />
        </button>
        <div className="flex-1" />
        <button
          type="button"
          onClick={onClose}
          aria-label="Close the Dex"
          className={`${tabBase} bg-maroon`}
        >
          <img src={exitIcon} alt="" className="h-4" />
        </button>
      </div>

      {/* Own bg + z-10 so the toolbar tabs' hidden extensions sit underneath
          this area and emerge from it on hover. */}
      <div className="relative z-10 flex min-h-0 flex-1 flex-col bg-coral">
        {view === 'number' && (
          <div className="px-3 pt-3">
            <input
              type="search"
              value={query}
              onChange={(e) => setQuery(e.target.value)}
              placeholder="Search name or #"
              aria-label="Search your Pokémon by name or dex number"
              autoComplete="off"
              autoCorrect="off"
              spellCheck={false}
              className="w-full border-2 border-ink bg-paper px-2 py-1.5 text-xs text-ink shadow-[2px_2px_0_0_var(--color-ink)] outline-none placeholder:text-ink/45 focus:bg-white"
            />
          </div>
        )}
        <div className="grid flex-1 grid-cols-4 content-start gap-2 overflow-y-auto p-3">
          {view === 'number' && shownCells.length === 0 && (
            <p className="col-span-4 py-6 text-center text-xs leading-relaxed text-paper">
              {cells.length === 0
                ? 'Finish a puzzle to start your Dex!'
                : 'No matches.'}
            </p>
          )}
          {shownCells.map(({ slug, puzzle, id }) => {
            // Label content follows the sort: the box's calendar date in
            // calendar view, the species' National Dex number in dex view.
            const dexLabel = `#${id ?? '?'}`
            const result = loadResult(puzzle.date)
            // Completed either way — the answer was revealed, so the Dex shows
            // it in colour; the corner mark records whether it was earned.
            const won = result?.status === 'won'
            const completed = won || result?.status === 'lost'
            const name = pokemonBySlug(slug)?.displayName ?? slug
            // The puzzle's own ET date, parsed to local midnight so it formats
            // as the intended day rather than slipping back one. Pinned to
            // en-US numeric M/D/YY per the design call, not the viewer locale —
            // the 2-digit year is what lets it fit the box at a legible size.
            const dateLabel = new Date(
              `${puzzle.date}T00:00:00`,
            ).toLocaleDateString('en-US', {
              month: 'numeric',
              day: 'numeric',
              year: '2-digit',
            })
            return (
              <button
                key={slug}
                type="button"
                onClick={() => onSelectDate(puzzle.date)}
                aria-label={
                  completed
                    ? `${name}, ${won ? 'solved' : 'missed'} — open puzzle #${puzzle.number} (${dateLabel})`
                    : `Unsolved puzzle #${puzzle.number} (${dateLabel})`
                }
                // Box + caption as one column, all inside the button so the
                // caption is part of the tap target. Slight drop shadow lifts
                // the box off the drawer; hover feedback is a brightness pop
                // rather than a size change.
                className="@container block w-full transition-[filter,transform] duration-100 hover:brightness-110 active:scale-95"
              >
                <span className="relative block aspect-[287/278] rounded-2xl bg-paper p-1.5 shadow-[2px_2px_0_0_rgba(32,32,32,0.25)]">
                  {/* The polygon art is the box's content: full colour once
                      completed, black silhouette (the same treatment as the
                      game's first clue stage) while unsolved. */}
                  <DexThumb slug={slug} silhouette={!completed} />
                  {completed && (
                    <span
                      aria-hidden
                      className={`absolute top-1 right-1.5 leading-none text-[min(0.8rem,15cqw)] ${
                        won ? 'text-emerald-600' : 'text-poke-red'
                      }`}
                    >
                      {won ? '✓' : '×'}
                    </span>
                  )}
                </span>
                <CellLabel kind={view === 'calendar' ? 'date' : 'number'}>
                  {view === 'calendar' ? dateLabel : dexLabel}
                </CellLabel>
              </button>
            )
          })}
        </div>
      </div>
    </div>
  )
}
