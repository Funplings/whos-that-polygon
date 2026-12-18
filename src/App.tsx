import { useEffect, useMemo, useRef, useState } from 'react'
import { Analytics } from '@vercel/analytics/react'
import { PuzzleImage } from './components/PuzzleImage'
import { SearchBar } from './components/SearchBar'
import { GuessRow } from './components/GuessRow'
import { SolutionBox, SwapButton } from './components/SolutionBox'
import { StatsModal } from './components/StatsModal'
import { ShareBar } from './components/ShareBar'
import { SideTabs, type PanelView } from './components/SideTabs'
import { ClueProgression } from './components/ClueProgression'
import { GenHint } from './components/GenHint'
import { BirthdayModal } from './components/BirthdayModal'
import { UpdateNotice } from './components/UpdateNotice'
import { Confetti } from './components/Confetti'
import { NavArrow } from './components/NavArrow'
import { SkipConfirm } from './components/SkipConfirm'
import { useGame } from './game/useGame'
import { isCorrectGuess, pokemonBySlug } from './game/pokemon'
import {
  STAGING,
  clearSharedPuzzleParam,
  lastScheduledDate,
  msUntilNextPuzzle,
  puzzlesThrough,
  sharedPuzzleDate,
  todayISO,
} from './game/puzzle'
import { PIECES } from './game/pieces'
import { LUCKSTEP_PIECES } from './game/birthday'
import {
  hasSeenCorrectionNotice,
  hasSeenRules,
  isSkipConfirmOff,
  loadResult,
  markCorrectionNoticeSeen,
  markRulesSeen,
  turnSkipConfirmOff,
} from './lib/storage'
import { useGlobalResults } from './lib/globalResults'
import { useSlideNav } from './lib/useSlideNav'
import { useKeyboardMode } from './lib/useKeyboardMode'
import { TypingStrip } from './components/TypingStrip'
import { playBirthdayJingle, playLossBuzzer, playWinJingle } from './lib/sfx'
import logo from './resources/images/assets/Logo.svg'
import { SKIP, type ClueStage } from './game/types'

// ?rays=parallel swaps the backdrop for the strictly-parallel comparison
// variant — a design A/B, not a player-facing switch.
const PARALLEL_RAYS =
  new URLSearchParams(window.location.search).get('rays') === 'parallel'

/** 2026-11-25 → 11/25/26, sliced straight from the ISO date so no timezone
 *  can shift it. */
function shortDate(dateISO: string): string {
  const [y, m, d] = dateISO.split('-')
  return `${m}/${d}/${y.slice(2)}`
}

function App() {
  const [today] = useState(() => todayISO())
  // A shared link (/?n=32) opens that day, as if picked from the Dex.
  const [selectedDate, setSelectedDate] = useState(
    () => sharedPuzzleDate(today) ?? today,
  )
  // Once read, the number leaves the address bar: it's an entry point, not
  // state. Left in, a reload would jump back to that day after the player
  // had moved on in the Dex, and today's puzzle opened via its own number
  // would miss the midnight rollover (which only reloads into today).
  useEffect(clearSharedPuzzleParam, [])
  // Tapping an empty guess slot focuses the answer bar (see GuessRow).
  const searchInputRef = useRef<HTMLInputElement>(null)
  const game = useGame(selectedDate)
  // Staging lists the whole schedule, future days included, for checking
  // puzzles before they go out.
  const archivePuzzles = useMemo(
    () => puzzlesThrough(STAGING ? lastScheduledDate() : today),
    [today],
  )
  const isTodayPuzzle =
    !game.preview &&
    !game.dateOverride &&
    !game.birthday &&
    game.puzzle.date === today
  const ended = game.status !== 'playing'
  // Typing on a phone, the layout stays as it is: the answer bar is at the
  // top, so the keyboard just comes up over the bottom of the starburst and
  // the bar stays in view. The keyboard hook still runs for what it does
  // beside the condensed view: it stops a drag panning the page under the
  // keyboard, and puts the page back at the top if iOS leaves it scrolled.
  // (Its condensed view is switched off here; the code for it stays while
  // this layout is being tried.)
  const pageRef = useRef<HTMLDivElement>(null)
  const keyboard = useKeyboardMode(searchInputRef, pageRef, !ended)
  const condensed = false as boolean
  const fold = `fold ${condensed ? 'fold-closed' : ''}`

  // Don't interrupt manual testing with the first-visit rules panel.
  const [panel, setPanel] = useState<PanelView | null>(() =>
    !game.preview && !hasSeenRules() ? 'help' : null,
  )
  // The one-time puzzle #101 apology. Kept out of previews and the birthday
  // level, which aren't the real game.
  const [noticeOpen, setNoticeOpen] = useState(
    () =>
      !game.preview &&
      !game.dateOverride &&
      !game.birthday &&
      !hasSeenCorrectionNotice(),
  )
  function closeNotice() {
    markCorrectionNoticeSeen()
    setNoticeOpen(false)
  }
  // The selected clue stage and guesses/solution toggle are DERIVED from
  // keyed picks rather than synced by effects: an effect-based reset painted
  // one frame of the new puzzle with the previous puzzle's view before
  // correcting itself, which re-ran the stage cross-fade on every Dex
  // navigation. A pick only applies while its key matches; any change of
  // puzzle (or newly unlocked stage) falls back to the default in the same
  // render.
  const puzzleKey = game.puzzle.date + game.puzzle.answer
  const stageKey = puzzleKey + game.clueStage
  const [stagePick, setStagePick] = useState<{
    key: string
    stage: ClueStage
  } | null>(null)
  const selectedClueStage =
    stagePick?.key === stageKey ? stagePick.stage : game.clueStage
  // The finished game leads with the solution; the corner button swaps the
  // guess list back in (and vice versa).
  const [solutionPick, setSolutionPick] = useState<{
    key: string
    show: boolean
  } | null>(null)
  const showSolution =
    solutionPick?.key === puzzleKey ? solutionPick.show : true
  // The Stats popup, opened from beside the share button. Keyed like the
  // picks above so switching days from the Dex never leaves it open.
  const [statsFor, setStatsFor] = useState<string | null>(null)
  const statsOpen = statsFor === puzzleKey
  // The Skip confirmation, keyed to the exact guess it would skip: switching
  // days, or the guess being made some other way, closes it.
  const skipKey = `${puzzleKey}:${game.guesses.length}`
  const [skipFor, setSkipFor] = useState<string | null>(null)
  const skipOpen = skipFor === skipKey && game.status === 'playing'
  // Straight through once "Don't show again" was ticked.
  const skip = () =>
    isSkipConfirmOff() ? game.skipGuess() : setSkipFor(skipKey)
  // The gen hint's shown/hidden, keyed like the picks above: each puzzle
  // starts hidden, or revealed if it was opened earlier that day. Held here
  // so the full view's chip and the typing strip's agree.
  const [hintPick, setHintPick] = useState<{
    key: string
    shown: boolean
  } | null>(null)
  const hintShown =
    hintPick?.key === puzzleKey ? hintPick.shown : game.hintUsed
  function toggleHint() {
    // Every reveal is reported; useGame decides whether it counts as a hint.
    if (!hintShown) game.markHintUsed()
    setHintPick({ key: puzzleKey, shown: !hintShown })
  }

  // Finished games report to the global tally and load it. Date probes
  // (/MM-DD-YYYY) can look but don't submit — they're not real plays. The
  // birthday level neither submits nor loads: its Stats button opens the
  // birthday popup instead.
  const finishedGame =
    ended && !game.preview && !game.birthday
      ? {
          guesses: game.guesses.length,
          won: game.status === 'won',
          // Skips use up a guess but aren't a name anyone guessed.
          wrong: game.guesses.filter(
            (g) => g !== SKIP && !isCorrectGuess(g, game.puzzle.answer),
          ),
        }
      : null
  const globalResults = useGlobalResults(
    game.puzzle.date,
    finishedGame,
    !game.dateOverride && !game.birthday && !STAGING,
  )

  // Pokémon that were the answer on a day the player finished, won or lost,
  // marked with a pokeball in the guess dropdown so they know it's been used.
  // Read fresh each render rather than memoised — it's a few dozen
  // localStorage reads, and App only re-renders on game events, so a result
  // always shows up on the next day's dropdown.
  const caughtSlugs = new Set<string>()
  for (const p of archivePuzzles) {
    const status = loadResult(p.date)?.status
    if (status === 'won' || status === 'lost') caughtSlugs.add(p.answer)
  }
  // One shake+sparkle on the pokeball tab, a second after the puzzle resolves,
  // to say the result landed in the Dex. Delayed so the player reads the
  // solution first; only fires on a transition actually played this session.
  const [dexNotify, setDexNotify] = useState(false)
  // Birthday-level win: confetti from the top, unmounted once it's all fallen.
  const [confetti, setConfetti] = useState(false)
  // Status is tracked per puzzle: without the key, opening an already-finished
  // day from the Dex reads as a playing→won "transition" and would ring the
  // jingle and shake the pokeball just for browsing.
  const prevResult = useRef({
    key: game.puzzle.date + game.puzzle.answer,
    status: game.status,
  })

  useEffect(() => {
    const key = game.puzzle.date + game.puzzle.answer
    const was = prevResult.current
    prevResult.current = { key, status: game.status }
    const resolvedThisSession =
      ended && was.key === key && was.status === 'playing'
    if (!resolvedThisSession) return

    // The birthday level swaps the fanfare for Happy Birthday and confetti,
    // and has no Dex to notify.
    if (game.birthday) {
      if (game.status === 'won') {
        playBirthdayJingle()
        setConfetti(true)
      } else {
        playLossBuzzer()
      }
      return
    }

    // The result jingle — square-wave chiptune, see lib/sfx. Previews get the
    // sound too (it's feedback on the guess), but not the Dex notification.
    if (game.status === 'won') playWinJingle()
    else playLossBuzzer()

    if (game.preview) return
    const showTimer = setTimeout(() => setDexNotify(true), 1000)
    const hideTimer = setTimeout(() => setDexNotify(false), 3500)
    return () => {
      clearTimeout(showTimer)
      clearTimeout(hideTimer)
    }
  }, [
    ended,
    game.status,
    game.preview,
    game.birthday,
    game.puzzle.date,
    game.puzzle.answer,
  ])

  // The puzzle is resolved once when the app mounts, so past midnight the page
  // would keep serving yesterday's polygon — and save guesses against
  // yesterday's date. Reloading swaps in the new one. Progress is persisted
  // per date, so nothing in flight is lost. (The visible countdown is gone by
  // design; the rollover behaviour stays.)
  useEffect(() => {
    if (!isTodayPuzzle) return
    const id = setInterval(() => {
      if (msUntilNextPuzzle() === 0) window.location.reload()
    }, 1000)
    return () => clearInterval(id)
  }, [isTodayPuzzle])

  function closePanel(next: PanelView | null) {
    if (panel === 'help' && next === null) markRulesSeen()
    setPanel(next)
  }

  const gen = pokemonBySlug(game.puzzle.answer)?.gen

  // Split-into-shapes, once the puzzle is over. During play it's the single
  // polygon PNG — exactly the art the puzzle was made with, and one image to
  // load; the separate shapes (game/pieces) only load at the end, quietly
  // taking over from the PNG since stacked they're the same picture.
  const pieces = !ended
    ? undefined
    : game.birthday
      ? LUCKSTEP_PIECES
      : PIECES[game.puzzle.answer]
  const [splitFor, setSplitFor] = useState<string | null>(null)
  const split = ended && splitFor === puzzleKey

  // Previous/next puzzle: steps through the same released days the Dex's
  // calendar lists, exactly as if picked there. Off for previews, date
  // probes and the birthday level, which sit outside the schedule.
  const navIndex =
    game.preview || game.dateOverride || game.birthday
      ? -1
      : archivePuzzles.findIndex((p) => p.date === game.puzzle.date)
  const prevDate = navIndex > 0 ? archivePuzzles[navIndex - 1].date : null
  const nextDate =
    navIndex >= 0 && navIndex < archivePuzzles.length - 1
      ? archivePuzzles[navIndex + 1].date
      : null
  // Swiping the starburst sideways does the same on touch screens, like
  // turning a page: it follows the finger, then slides off as the
  // neighbouring day slides in. The arrows play the same slide.
  const slide = useSlideNav({ prev: prevDate, next: nextDate }, setSelectedDate)
  // Preload the neighbouring days' art, so the incoming puzzle is already
  // there as it slides in rather than popping in after.
  const prevImage = navIndex > 0 ? archivePuzzles[navIndex - 1].image : null
  const nextImage = nextDate ? archivePuzzles[navIndex + 1].image : null
  useEffect(() => {
    for (const src of [prevImage, nextImage]) {
      if (src) new Image().src = src
    }
  }, [prevImage, nextImage])

  return (
    // One screen, no scrolling: top bar, starburst filling the middle, and the
    // controls locked to the bottom. overflow-clip (not hidden) so no scroll
    // container forms around the fixed-position drawer.
    // Condensed, padding fits the content into the visible area above the
    // keyboard, while the page (and its backdrop) stays full height beneath.
    <div
      ref={pageRef}
      className={`eyecatch keyboard-ease flex h-dvh flex-col overflow-clip ${
        PARALLEL_RAYS ? 'eyecatch-parallel' : ''
      }`}
      style={
        condensed
          ? {
              paddingTop: keyboard.insets.top,
              paddingBottom: keyboard.insets.bottom,
            }
          : undefined
      }
    >
      {/* The logo anchors the top-left corner. */}
      <div className={fold}>
        <header className="flex items-start justify-between gap-3 px-3 pt-3">
          <img
            src={logo}
            alt="Who’s That Polygon?"
            className="logo-outline h-10 w-auto lg:h-12"
          />
          {/* The puzzle's own date, which is the Eastern one it rolls over on —
            not the viewer's local date. Those differ for most of the world for
            part of each day, and showing the local one would label the puzzle
            with a date it doesn't belong to. */}
          {game.birthday ? (
            <div className="gb-frame gb-frame-sm bg-paper px-2 text-sm text-ink">
              Birthday Special
            </div>
          ) : (
            !game.preview && (
              <div className="flex items-center gap-0.5">
                <NavArrow
                  direction="prev"
                  onClick={prevDate ? () => slide.go('prev') : undefined}
                />
                {/* Fixed width, so the box and arrows hold still from day to
                  day: 14.875em is the widest this text can get up to #999.
                  Pokemon Classic's digits are 1.125em except "1" (1em), "#"
                  is 0.875em, "/" 1.125em and " - " 1.625em, so the worst
                  case is three non-1 digits and an all-wide date, e.g.
                  "#200 - 02/02/26" (4.25 + 1.625 + 9). From #1000
                  (2029-05-13) it outgrows this and widens, rather than
                  clipping. */}
                <div className="gb-frame gb-frame-sm bg-paper px-1 text-sm whitespace-nowrap text-ink">
                  <span className="inline-block min-w-[14.875em] text-center">
                    <span className="pixel-bold">#{game.puzzle.number}</span> -{' '}
                    {shortDate(game.puzzle.date)}
                  </span>
                </div>
                <NavArrow
                  direction="next"
                  onClick={nextDate ? () => slide.go('next') : undefined}
                />
              </div>
            )
          )}
        </header>
      </div>

      {/* Testing banners, floated so they never disturb the fixed layout:
          low over the starburst, clear of the answer bar at the top. */}
      {!condensed &&
        (STAGING || game.preview || game.dateOverride || game.previewMiss) && (
          <div className="pointer-events-none absolute inset-x-4 bottom-8 z-30 flex flex-col items-center gap-1">
            {STAGING && (
              <div className="border-2 border-ink bg-poke-red px-3 py-1 text-center text-xs text-white">
                Staging · all {archivePuzzles.length} puzzles unlocked · results
                not counted
              </div>
            )}
            {game.preview && (
              <div className="border-2 border-ink bg-gold px-3 py-1 text-center text-xs text-ink">
                Preview mode · testing <strong>{game.puzzle.answer}</strong> ·
                not saved
              </div>
            )}
            {game.dateOverride && (
              <div className="border-2 border-ink bg-sky-300 px-3 py-1 text-center text-xs text-ink">
                Testing <strong>{game.dateOverride}</strong> · puzzle #
                {game.puzzle.number} · not saved
              </div>
            )}
            {game.previewMiss && (
              <div className="border-2 border-ink bg-paper px-3 py-1 text-center text-xs text-poke-red">
                No polygon found for “{game.previewMiss}” — showing today’s
                puzzle instead.
              </div>
            )}
          </div>
        )}

      {/* The controls stack sits at the top, answer bar first, so that
          typing on a phone the bar stays in view above the keyboard without
          iOS panning the page, with the starburst filling what's left below.
          It never changes height: the clue toggle is always shown (stages
          not yet unlocked render greyed out), the guesses/solution views
          match at 8.5rem, and the input/share slot is fixed at h-16 — so the
          starburst never resizes mid-game. The guesses/solution box's pt-3
          leaves the swap button that pokes above it clear of the toggle (and
          inside its fold, which clips). */}
      <div
        className={`keyboard-ease mx-auto flex w-full max-w-sm flex-col px-4 ${
          condensed ? 'pt-2' : 'pt-3'
        }`}
      >
        <div className="flex h-16 flex-col justify-center">
          {ended && !game.preview ? (
            <ShareBar
              status={game.status}
              guessCount={game.guesses.length}
              puzzleNumber={game.puzzle.number}
              hintUsed={game.hintUsed}
              onStats={() => setStatsFor(puzzleKey)}
              {...(game.birthday && {
                heading: 'Who’s That Polygon? Birthday Special',
                url: `${window.location.origin}/alex-birthday`,
              })}
            />
          ) : (
            <SearchBar
              disabled={ended}
              onSubmit={game.submitGuess}
              inputRef={searchInputRef}
              caught={caughtSlugs}
            />
          )}
        </div>

        {/* While typing, the guess rows and hint row are folded away, so
            this strip, just under the answer bar, carries what of them
            still matters. */}
        <div
          className={`fold ${condensed ? '' : 'fold-closed'}`}
          inert={!condensed}
        >
          {/* The strip's padding sits a level in: on the fold's own child it
              would hold the gap open even while folded. */}
          <div>
            <TypingStrip
              guesses={game.guesses}
              puzzleKey={puzzleKey}
              gen={gen}
              hintShown={hintShown}
              onToggleHint={toggleHint}
              unlockedStage={game.clueStage}
              selectedStage={selectedClueStage}
              onSelectStage={(stage) => setStagePick({ key: stageKey, stage })}
              confirmSkip={!isSkipConfirmOff()}
              onSkip={game.skipGuess}
            />
          </div>
        </div>

        {/* The gen hint shares the view select's row rather than taking a
            strip of its own, which leaves the starburst more room on phones. */}
        <div className={fold}>
          <div className="flex gap-2 pt-1">
            {gen && (
              <GenHint gen={gen} shown={hintShown} onToggle={toggleHint} />
            )}
            <div className="min-w-0 flex-1">
              <ClueProgression
                unlockedStage={game.clueStage}
                selectedStage={selectedClueStage}
                onSelect={(stage) => setStagePick({ key: stageKey, stage })}
              />
            </div>
          </div>
        </div>

        <div className={fold}>
          <div className="py-3">
            {ended && showSolution ? (
              <SolutionBox
                status={game.status}
                answer={game.puzzle.answer}
                guessCount={game.guesses.length}
                onSwap={() => setSolutionPick({ key: puzzleKey, show: false })}
              />
            ) : (
              <div className="relative">
                <GuessRow
                  guesses={game.guesses}
                  answer={game.puzzle.answer}
                  onEmptySlotClick={
                    ended ? undefined : () => searchInputRef.current?.focus()
                  }
                  onSkip={ended ? undefined : skip}
                />
                {ended && (
                  <SwapButton
                    onClick={() =>
                      setSolutionPick({ key: puzzleKey, show: true })
                    }
                    label="Show the solution"
                    position="-top-2 -right-2"
                  />
                )}
              </div>
            )}
          </div>
        </div>
      </div>

      {/* touch-action keeps the browser from claiming sideways drags, which
          drive the slide; vertical panning and pinch-zoom stay native. */}
      {/* Condensed, tapping the starburst puts the keyboard away, and
          swiping doesn't change puzzle: typing stays on this one. */}
      <main
        className={`keyboard-ease min-h-0 flex-1 px-2 pt-2 [touch-action:pan-y_pinch-zoom] ${
          condensed ? 'pb-2' : 'pb-7'
        }`}
        onClick={condensed ? () => searchInputRef.current?.blur() : undefined}
        {...(condensed ? {} : slide.handlers)}
      >
        <div ref={slide.ref} className="h-full" style={slide.style}>
          <PuzzleImage
            slug={game.puzzle.answer}
            image={game.puzzle.image}
            clueStage={selectedClueStage}
            pieces={pieces}
            split={split}
            onToggleSplit={
              pieces ? () => setSplitFor(split ? null : puzzleKey) : undefined
            }
          />
        </div>
      </main>

      {/* Credits, tucked into the strip of padding under the starburst so
          they never collide with it. (The legal line lives in the
          help drawer, off the game view.) */}
      <footer
        className={`keyboard-ease pointer-events-none absolute right-2 bottom-2 left-2 z-10 text-right text-[0.6rem] leading-none text-white/75 ${
          condensed ? 'invisible opacity-0' : ''
        }`}
      >
        <p>
          website by{' '}
          <a
            href="https://funplings.github.io/"
            target="_blank"
            rel="noopener noreferrer"
            className="pointer-events-auto text-gold underline hover:text-amber-200"
          >
            funplings
          </a>
          , puzzles by{' '}
          <a
            href="https://bsky.app/profile/cryptanark.bsky.social"
            target="_blank"
            rel="noopener noreferrer"
            className="pointer-events-auto text-gold underline hover:text-amber-200"
          >
            cryptanark
          </a>
        </p>
      </footer>

      {skipOpen && (
        <SkipConfirm
          guessNumber={game.guesses.length + 1}
          last={game.guessesLeft === 1}
          onCancel={() => setSkipFor(null)}
          onConfirm={(dontShowAgain) => {
            if (dontShowAgain) turnSkipConfirmOff()
            setSkipFor(null)
            game.skipGuess()
          }}
        />
      )}
      {statsOpen && ended && game.birthday && (
        <BirthdayModal onClose={() => setStatsFor(null)} />
      )}
      {statsOpen && ended && !game.birthday && (
        <StatsModal
          results={globalResults}
          mine={
            game.status === 'won' ? (game.guesses.length as 1 | 2 | 3) : 'X'
          }
          puzzleNumber={game.puzzle.number}
          onClose={() => setStatsFor(null)}
        />
      )}

      {/* Hidden rather than unmounted, so the drawer keeps its state. */}
      <div className={condensed ? 'hidden' : 'contents'}>
        <SideTabs
          open={panel}
          onOpen={closePanel}
          puzzles={archivePuzzles}
          onSelectDate={setSelectedDate}
          notify={dexNotify}
          hideDex={game.birthday}
        />
      </div>

      {noticeOpen && <UpdateNotice onClose={closeNotice} />}

      {confetti && <Confetti onDone={() => setConfetti(false)} />}

      {/* Vercel Web Analytics — got dropped in the big App rewrite once
          already; renders nothing. */}
      <Analytics />
    </div>
  )
}

export default App
