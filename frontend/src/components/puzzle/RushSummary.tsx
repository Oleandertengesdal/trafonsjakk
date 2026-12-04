import { useId } from 'react'
import { Loader2, RotateCcw, Trophy } from 'lucide-react'
import type { RushResult } from '../../api/types'
import { useI18n } from '../../i18n/I18nProvider'
import { Button } from '../ui/Button'
import { RushStrip, type RushEnd, type RushTry } from './RushStrip'

/** After a run: how it ended, the score, your best (a new one?) and your place in the group. */
export function RushSummary({
  tries,
  reason,
  result,
  saving,
  starting,
  onAgain,
  onPick,
}: {
  tries: RushTry[]
  reason: RushEnd
  result: RushResult | null
  saving: boolean
  starting: boolean
  onAgain: () => void
  onPick: () => void
}) {
  const p = useI18n().t.puzzles
  const scoreId = useId()
  const headline = { time: p.endedTime, strikes: p.endedStrikes, stopped: p.endedStopped, all: p.endedAll }[reason]
  const score = result?.score ?? tries.filter((x) => x.solved).length
  return (
    <section aria-label={p.runResults} className="rise mx-auto flex w-full max-w-xl flex-col gap-5 rounded-panel border border-line bg-surface p-6">
      <h2 className="font-display text-2xl font-bold">{headline}</h2>
      <div className="flex flex-wrap items-end gap-x-6 gap-y-3">
        <div role="group" aria-labelledby={scoreId} className="flex flex-col">
          <span id={scoreId} className="text-sm text-muted">
            {p.score}
          </span>
          <span className="font-display text-[4rem] leading-none font-bold tracking-[-0.04em] tabular-nums">{score}</span>
        </div>
        <div className="flex min-h-14 flex-col gap-1 pb-1">
          {saving ? (
            <p className="flex items-center gap-2 text-[0.9375rem] text-muted">
              <Loader2 aria-hidden className="size-4 motion-safe:animate-spin" />
              {p.saving}
            </p>
          ) : (
            result && (
              <>
                {result.newBest && (
                  <p className="flex items-center gap-1.5 font-display text-lg font-semibold text-gold">
                    <Trophy aria-hidden className="size-5" />
                    {p.newBest}
                  </p>
                )}
                <p className="text-[0.9375rem] tabular-nums">{p.yourBest(result.best)}</p>
                <p className="text-[0.9375rem] text-muted">{p.rank(result.rank)}</p>
              </>
            )
          )}
        </div>
      </div>
      <RushStrip tries={tries} />
      <div className="flex flex-wrap gap-2">
        <Button onClick={onAgain} loading={starting}>
          <RotateCcw aria-hidden className="size-4" />
          {p.playAgain}
        </Button>
        <Button variant="secondary" onClick={onPick} disabled={starting}>
          {p.otherMode}
        </Button>
      </div>
    </section>
  )
}
