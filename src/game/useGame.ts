import { useCallback, useMemo, useState } from 'react'
import { isCorrectGuess } from './pokemon'
import { IS_BIRTHDAY, birthdayPuzzle } from './birthday'
import {
  overrideDateFromUrl,
  overrideSlugFromUrl,
  puzzleForDate,
  puzzleForPlay,
  puzzleForSlug,
  todayISO,
} from './puzzle'
import {
  loadHintUsed,
  loadResult,
  saveHintUsed,
  saveResult,
} from '../lib/storage'
import {
  MAX_GUESSES,
  SKIP,
  type ClueStage,
  type GameStatus,
  type Puzzle,
} from './types'

export interface GameState {
  puzzle: Puzzle
  guesses: string[]
  status: GameStatus
  clueStage: ClueStage
  guessesLeft: number
  submitGuess: (slug: string) => void
  /** Forfeits the current guess and moves on to the next clue stage. */
  skipGuess: () => void
  /** True once the generation hint was opened mid-game (the share text's "No Hints"). */
  hintUsed: boolean
  /** Records a hint reveal; ignored once the game is over. */
  markHintUsed: () => void
  /** True when playing a /slug preview (unpersisted). */
  preview: boolean
  /** A preview slug from the URL that has no polygon, for a "not found" hint. */
  previewMiss: string | null
  /** ISO date being previewed via a /MM-DD-YYYY URL, for checking the schedule. */
  dateOverride: string | null
  /** True on the /alex-birthday route (Luckstep, unpersisted, no stats). */
  birthday: boolean
}

function deriveStatus(guesses: string[], answer: string): GameStatus {
  if (guesses.some((g) => isCorrectGuess(g, answer))) return 'won'
  if (guesses.length >= MAX_GUESSES) return 'lost'
  return 'playing'
}

export function useGame(dateISO = todayISO()): GameState {
  // A /MM-DD-YYYY URL plays that day's scheduled puzzle, for checking the
  // schedule. Resolved before the slug override because both read the same path
  // segment — a date-shaped path is a date, anything else is a pokemon name.
  // The birthday route owns the path segment outright, so neither override
  // reads it.
  const dateOverride = useMemo(
    () => (IS_BIRTHDAY ? null : overrideDateFromUrl()),
    [],
  )
  const activeDate = dateOverride ?? dateISO

  // A /slug or ?pokemon=slug URL loads that Pokémon for manual testing.
  const requested = useMemo(
    () => (IS_BIRTHDAY || dateOverride ? null : overrideSlugFromUrl()),
    [dateOverride],
  )
  const override = useMemo(
    () => (requested ? puzzleForSlug(requested) : null),
    [requested],
  )
  const preview = override !== null
  const previewMiss = requested && !override ? requested : null

  const puzzle = useMemo(() => {
    if (IS_BIRTHDAY) return birthdayPuzzle(activeDate)
    if (dateOverride) return puzzleForDate(dateOverride)
    return override ?? puzzleForPlay(activeDate)
  }, [override, dateOverride, activeDate])
  // Neither a slug preview nor a date probe touches storage: they'd otherwise
  // read and write real results for days the player hasn't actually played.
  // The birthday level is replayable on every visit, so it doesn't either.
  const unpersisted = IS_BIRTHDAY || preview || dateOverride !== null

  // Guess state is keyed to the puzzle and swapped SYNCHRONOUSLY (React's
  // render-phase state adjustment) when the key changes. An effect-based
  // reset ran after paint, so switching days rendered one frame of the new
  // puzzle with the old puzzle's guesses — wrong status and clue stage for a
  // beat, which leaked answers, retriggered the stage cross-fade, and made
  // the result effects refire when opening finished days from the Dex.
  const puzzleKey = `${unpersisted ? 'u' : 'p'}:${activeDate}:${puzzle.answer}`
  const loadGuesses = () =>
    unpersisted ? [] : (loadResult(activeDate)?.guesses ?? [])
  const loadHint = () => !unpersisted && loadHintUsed(activeDate)
  const [store, setStore] = useState(() => ({
    key: puzzleKey,
    guesses: loadGuesses(),
    hintUsed: loadHint(),
  }))
  let { guesses, hintUsed } = store
  if (store.key !== puzzleKey) {
    guesses = loadGuesses()
    hintUsed = loadHint()
    setStore({ key: puzzleKey, guesses, hintUsed })
  }

  const status = deriveStatus(guesses, puzzle.answer)

  // While playing, the clue stage equals wrong guesses so far (0..2).
  // Once the game ends the full-color art is always shown.
  const clueStage: ClueStage =
    status === 'playing' ? (guesses.length as ClueStage) : 2

  const submitGuess = useCallback(
    (slug: string) => {
      setStore((prev) => {
        if (prev.key !== puzzleKey) return prev // stale submit for another day
        if (deriveStatus(prev.guesses, puzzle.answer) !== 'playing') return prev
        // No wasting guesses on repeats; skips can repeat, they're not names.
        if (slug !== SKIP && prev.guesses.includes(slug)) return prev
        const next = [...prev.guesses, slug]
        if (!unpersisted) {
          saveResult({
            date: activeDate,
            puzzleNumber: puzzle.number,
            answer: puzzle.answer,
            guesses: next,
            status: deriveStatus(next, puzzle.answer),
          })
        }
        return { ...prev, guesses: next }
      })
    },
    [activeDate, puzzle, puzzleKey, unpersisted],
  )

  const skipGuess = useCallback(() => submitGuess(SKIP), [submitGuess])

  // Only a reveal while still playing counts — peeking after the game is
  // over doesn't cost the "No Hints" line.
  const markHintUsed = useCallback(() => {
    setStore((prev) => {
      if (prev.key !== puzzleKey || prev.hintUsed) return prev
      if (deriveStatus(prev.guesses, puzzle.answer) !== 'playing') return prev
      if (!unpersisted) saveHintUsed(activeDate)
      return { ...prev, hintUsed: true }
    })
  }, [activeDate, puzzle, puzzleKey, unpersisted])

  return {
    puzzle,
    guesses,
    status,
    clueStage,
    guessesLeft: MAX_GUESSES - guesses.length,
    submitGuess,
    skipGuess,
    hintUsed,
    markHintUsed,
    preview,
    previewMiss,
    dateOverride,
    birthday: IS_BIRTHDAY,
  }
}
