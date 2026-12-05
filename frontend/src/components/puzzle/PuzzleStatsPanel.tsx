import { useId } from 'react'
import { useQuery } from '@tanstack/react-query'
import { Flame } from 'lucide-react'
import { puzzlesApi } from '../../api/endpoints'
import type { PuzzleStats } from '../../api/types'
import { useI18n } from '../../i18n/I18nProvider'
import { Rating } from '../chess/PlayerLink'
import { ErrorNotice } from '../ui/ErrorNotice'
import { Panel } from '../ui/Panel'
import { Skeleton } from '../ui/Skeleton'
import { Sparkline } from '../year/Sparkline'
import { themeName } from './puzzleText'
import { puzzleKeys } from './useReportAttempt'

/** Your puzzle rating, how it went lately, your streak, and how you do per theme. */
export function PuzzleStatsPanel() {
  const p = useI18n().t.puzzles
  const q = useQuery({ queryKey: puzzleKeys.me, queryFn: puzzlesApi.me })
  return (
    <Panel title={p.stats}>
      {q.isPending ? (
        <div className="flex flex-col gap-3 p-5">
          <Skeleton className="h-10 w-28" />
          <Skeleton className="h-16 w-full" />
        </div>
      ) : q.isError ? (
        <ErrorNotice error={q.error} onRetry={() => void q.refetch()} />
      ) : (
        <Stats stats={q.data} />
      )}
    </Panel>
  )
}

function Stats({ stats }: { stats: PuzzleStats }) {
  const { t, f } = useI18n()
  const p = t.puzzles
  const labelId = useId()
  const r = stats.rating
  const history = stats.history
  return (
    <div className="flex flex-col gap-4 px-5 pt-2 pb-5">
      <div className="flex flex-wrap items-end justify-between gap-x-4 gap-y-2">
        <div role="group" aria-labelledby={labelId} className="flex flex-col">
          <span id={labelId} className="text-[0.8125rem] text-muted">
            {p.yourRating}
          </span>
          <span className="flex items-baseline gap-2">
            <Rating value={r.rating} provisional={r.provisional} className="font-display text-[2.5rem] leading-none font-bold tracking-[-0.03em]" />
            <span className="text-sm text-faint tabular-nums">±{r.rd}</span>
          </span>
        </div>
        {history.length >= 2 && (
          <figure className="m-0 w-32 text-accent sm:w-40">
            <Sparkline start={history[0].rating} points={history.slice(1).map((h) => h.rating)} className="h-10 w-full" />
            <figcaption className="sr-only">{p.historyCaption(history.length, history[0].rating, history[history.length - 1].rating)}</figcaption>
          </figure>
        )}
      </div>

      {r.attempts === 0 ? (
        <p className="text-[0.9375rem] text-muted">{p.noAttempts}</p>
      ) : (
        <dl className="grid grid-cols-3 gap-2 text-center">
          <div className="rounded-control bg-raised/60 px-2 py-2">
            <dt className="text-[0.75rem] text-muted">{p.solvedShort}</dt>
            <dd className="font-display text-lg font-semibold tabular-nums">{f.pct(r.solved / r.attempts)}</dd>
          </div>
          <div className="rounded-control bg-raised/60 px-2 py-2">
            <dt className="text-[0.75rem] text-muted">{p.streak}</dt>
            <dd className="flex items-center justify-center gap-1 font-display text-lg font-semibold tabular-nums">
              {r.streak >= 3 && <Flame aria-hidden className="size-4 text-accent" />}
              {r.streak}
            </dd>
          </div>
          <div className="rounded-control bg-raised/60 px-2 py-2">
            <dt className="text-[0.75rem] text-muted">{p.bestStreak}</dt>
            <dd className="font-display text-lg font-semibold tabular-nums">{r.bestStreak}</dd>
          </div>
        </dl>
      )}
      {r.attempts > 0 && <p className="-mt-2 text-sm text-muted">{p.solvedOf(r.solved, r.attempts)}</p>}

      {stats.themes.length > 0 && (
        <div className="flex flex-col gap-2">
          <h3 className="text-sm font-medium">{p.byTheme}</h3>
          <ul className="flex flex-col gap-1.5">
            {stats.themes.slice(0, 5).map((x) => {
              const share = x.attempts ? x.solved / x.attempts : 0
              return (
                <li key={x.theme} className="grid grid-cols-[minmax(0,1fr)_5rem_2.75rem] items-center gap-3 text-sm">
                  <span className="truncate">{themeName(t, x.theme)}</span>
                  <span aria-hidden className="h-1.5 overflow-hidden rounded-full bg-raised">
                    <span className="block h-full rounded-full bg-win" style={{ width: `${Math.round(share * 100)}%` }} />
                  </span>
                  <span className="text-right text-muted tabular-nums">
                    <span aria-hidden>{f.pct(share)}</span>
                    <span className="sr-only">{p.solvedOf(x.solved, x.attempts)}</span>
                  </span>
                </li>
              )
            })}
          </ul>
        </div>
      )}
    </div>
  )
}
