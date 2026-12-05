import { useState } from 'react'
import { pokemonBySlug } from '../game/pokemon'
import { MAX_GUESSES, SKIP } from '../game/types'
import { GenHint } from './GenHint'
import { ClueProgression } from './ClueProgression'
import type { ClueStage } from '../game/types'

interface Props {
  guesses: string[]
  /** Identifies the puzzle, for keying the Skip confirmation. */
  puzzleKey: string
  gen?: number
  hintShown: boolean
  onToggleHint: () => void
  unlockedStage: ClueStage
  selectedStage: ClueStage
  onSelectStage: (stage: ClueStage) => void
  /** Whether Skip asks first (the "Don't show again" setting). */
  confirmSkip: boolean
  onSkip: () => void
}

const pressable =
  'transition-[translate,box-shadow] duration-75 active:translate-x-0.5 active:shadow-none'

/**
 * What stays on screen while typing on a phone, when the guess rows and the
 * hint/view row fold away: the guesses so far (flagging the last one), the
 * gen hint, the view select and Skip.
 *
 * Nothing here may take focus from the guess field — that would put the
 * keyboard away and unfold the view — so every button cancels its
 * mousedown. Skip confirms in place for the same reason: a second tap on the
 * same button, rather than the dialog the full view uses.
 */
export function TypingStrip({
  guesses,
  puzzleKey,
  gen,
  hintShown,
  onToggleHint,
  unlockedStage,
  selectedStage,
  onSelectStage,
  confirmSkip,
  onSkip,
}: Props) {
  const current = guesses.length + 1
  const last = current === MAX_GUESSES
  // Armed for one particular guess: a guess made meanwhile disarms it.
  const armKey = `${puzzleKey}:${current}`
  const [armedFor, setArmedFor] = useState<string | null>(null)
  const armed = armedFor === armKey
  const keepFocus = (e: React.MouseEvent) => e.preventDefault()

  return (
    <div className="flex flex-col gap-2 pb-2" onMouseDown={keepFocus}>
      {guesses.length > 0 && (
        <ul className="flex gap-2">
          {guesses.map((slug, i) => (
            <li
              key={i}
              className={`flex h-7 min-w-0 flex-1 items-center justify-between gap-1 border-2 border-poke-red px-2 text-[0.625rem] ${
                slug === SKIP ? 'bg-paper/70 text-ink/50' : 'bg-paper text-poke-red'
              }`}
            >
              <span className="truncate">
                {slug === SKIP
                  ? 'Skipped'
                  : (pokemonBySlug(slug)?.displayName ?? slug)}
              </span>
              <span aria-hidden className="shrink-0">
                {slug === SKIP ? '–' : '×'}
              </span>
            </li>
          ))}
          {/* The last guess's slot, flagged so it doesn't come as a
              surprise that this one ends the game. */}
          {last && (
            <li className="flex h-7 shrink-0 items-center border-2 border-ink bg-ink px-2 text-[0.625rem] whitespace-nowrap text-gold">
              Last guess!
            </li>
          )}
        </ul>
      )}
      {/* Armed, the confirmation takes over the row: there isn't room
          for it beside the hint on a phone. */}
      <div className="flex h-7 items-center gap-2">
        {gen && !armed && (
          <GenHint gen={gen} shown={hintShown} onToggle={onToggleHint} compact />
        )}
        {armed ? (
          <p
            className="min-w-0 flex-1 truncate text-xs text-white"
            aria-live="polite"
          >
            {last ? 'Give up?' : `Skip guess ${current}?`}
          </p>
        ) : (
          <div className="min-w-0 flex-1">
            <ClueProgression
              unlockedStage={unlockedStage}
              selectedStage={selectedStage}
              onSelect={onSelectStage}
              compact
            />
          </div>
        )}
        {armed && (
          <button
            type="button"
            onClick={() => setArmedFor(null)}
            className={`border-2 border-ink bg-paper px-2 py-0.5 text-xs text-ink shadow-[2px_2px_0_0_var(--color-ink)] ${pressable}`}
          >
            Cancel
          </button>
        )}
        <button
          type="button"
          onClick={() => {
            if (confirmSkip && !armed) return setArmedFor(armKey)
            setArmedFor(null)
            onSkip()
          }}
          className={`border-2 border-ink px-2 py-0.5 text-xs text-ink shadow-[2px_2px_0_0_var(--color-ink)] ${pressable} ${
            armed ? 'bg-gold' : 'bg-paper'
          }`}
        >
          {armed && last ? 'Give up' : 'Skip'}
        </button>
      </div>
    </div>
  )
}
