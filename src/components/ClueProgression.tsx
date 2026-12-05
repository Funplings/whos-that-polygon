import type { ClueStage } from '../game/types'

interface Props {
  unlockedStage: ClueStage
  selectedStage: ClueStage
  onSelect: (stage: ClueStage) => void
  /** The shorter bar for the typing strip (TypingStrip). */
  compact?: boolean
}

const STAGES: Array<{ stage: ClueStage; label: string }> = [
  { stage: 0, label: 'Shadow' },
  { stage: 1, label: 'B&W' },
  { stage: 2, label: 'Color' },
]

export function ClueProgression({
  unlockedStage,
  selectedStage,
  onSelect,
  compact,
}: Props) {
  return (
    <div
      className={`mx-auto grid w-full max-w-sm grid-cols-3 border-2 border-ink bg-paper ${
        compact ? 'h-7 p-0.5' : 'h-11 p-1'
      }`}
      role="group"
      aria-label="Puzzle view"
    >
      {STAGES.map(({ stage, label }) => {
        const unlocked = stage <= unlockedStage
        const selected = stage === selectedStage

        return (
          <button
            key={stage}
            type="button"
            disabled={!unlocked}
            aria-pressed={selected}
            aria-label={`${label} view${unlocked ? '' : ' locked'}`}
            onClick={() => onSelect(stage)}
            className={`min-w-0 transition-colors ${
              compact
                ? 'px-0.5 text-[0.5rem]'
                : 'px-1 text-[0.6rem] max-[359px]:text-[0.5rem]'
            } ${
              // Selected reads as Game Boy inverse video: ink box, paper text.
              selected
                ? 'bg-ink text-paper'
                : unlocked
                  ? 'text-ink hover:bg-ink/10 active:bg-ink/25'
                  : 'cursor-not-allowed text-ink/35'
            }`}
          >
            <span className="block truncate">{label}</span>
          </button>
        )
      })}
    </div>
  )
}
