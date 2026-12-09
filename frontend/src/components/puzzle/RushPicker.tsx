import { useQuery } from '@tanstack/react-query'
import { Hourglass, Loader2, Shield, Timer } from 'lucide-react'
import { puzzlesApi } from '../../api/endpoints'
import type { RushMode } from '../../api/types'
import { useI18n } from '../../i18n/I18nProvider'
import { RUSH_MODES } from './puzzleText'
import { puzzleKeys } from './useReportAttempt'

const icons = { THREE_MINUTES: Timer, FIVE_MINUTES: Hourglass, SURVIVAL: Shield } as const

/** Choose a Puzzle Rush mode, with your best in each. */
export function RushPicker({ onStart, starting }: { onStart: (mode: RushMode) => void; starting: RushMode | null }) {
  const p = useI18n().t.puzzles
  const me = useQuery({ queryKey: puzzleKeys.me, queryFn: puzzlesApi.me })
  const best = (mode: RushMode) => me.data?.rushBests.find((b) => b.mode === mode)?.score
  return (
    <div className="flex flex-col gap-4">
      <div>
        <h2 className="font-display text-xl font-semibold">{p.rushTitle}</h2>
        <p className="max-w-[60ch] text-[0.9375rem] text-muted">{p.rushIntro}</p>
      </div>
      <div className="grid grid-cols-1 gap-3 sm:grid-cols-3">
        {RUSH_MODES.map((mode) => {
          const Icon = icons[mode]
          const score = best(mode)
          return (
            <button
              key={mode}
              type="button"
              onClick={() => onStart(mode)}
              disabled={starting !== null}
              className="group flex flex-col items-start gap-1 rounded-panel border border-line bg-surface p-5 text-left transition-[border-color,transform] hover:border-accent/60 focus-visible:outline-2 focus-visible:outline-accent active:translate-y-px disabled:cursor-not-allowed disabled:opacity-60"
            >
              <span className="flex w-full items-center justify-between gap-2 font-display text-xl font-semibold">
                {p.modes[mode]}
                {starting === mode ? (
                  <Loader2 aria-hidden className="size-5 text-accent motion-safe:animate-spin" />
                ) : (
                  <Icon aria-hidden className="size-5 text-accent" />
                )}
              </span>
              <span className="text-sm text-muted">{p.modeHints[mode]}</span>
              <span className="mt-3 text-[0.9375rem] font-medium tabular-nums">{score !== undefined ? p.yourBest(score) : me.isPending ? '\u00a0' : p.noBest}</span>
            </button>
          )
        })}
      </div>
    </div>
  )
}
