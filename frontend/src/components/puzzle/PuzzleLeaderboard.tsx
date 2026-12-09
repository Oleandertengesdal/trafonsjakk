// The group's puzzle ratings, and the best Puzzle Rush score in each mode.
import { useId } from 'react'
import { Link } from 'react-router'
import { useQuery } from '@tanstack/react-query'
import { Puzzle } from 'lucide-react'
import { puzzlesApi } from '../../api/endpoints'
import type { PuzzleLeaderboard as Board, RushMode } from '../../api/types'
import { useAuth } from '../../auth/AuthProvider'
import { useI18n } from '../../i18n/I18nProvider'
import { cn } from '../../lib/cn'
import { Avatar } from '../chess/Avatar'
import { Rating } from '../chess/PlayerLink'
import { PlayerName } from '../chess/PlayerName'
import { EmptyState } from '../ui/EmptyState'
import { ErrorNotice } from '../ui/ErrorNotice'
import { Panel } from '../ui/Panel'
import { SkeletonRows } from '../ui/Skeleton'
import { RUSH_MODES } from './puzzleText'
import { puzzleKeys } from './useReportAttempt'

export function PuzzleLeaderboard() {
  const p = useI18n().t.puzzles
  const q = useQuery({ queryKey: puzzleKeys.leaderboard, queryFn: puzzlesApi.leaderboard })
  if (q.isError)
    return (
      <Panel>
        <ErrorNotice error={q.error} onRetry={() => void q.refetch()} />
      </Panel>
    )
  return (
    <div className="flex flex-col gap-6">
      <Panel title={p.ratingsTitle}>{q.data ? <Ratings rows={q.data.ratings} /> : <SkeletonRows rows={6} />}</Panel>
      <Panel title={p.rushBests}>
        {q.data ? (
          <div className="grid grid-cols-1 gap-px bg-line sm:grid-cols-3">
            {RUSH_MODES.map((mode) => (
              <RushBests key={mode} mode={mode} entries={q.data.rush.find((r) => r.mode === mode)?.entries ?? []} />
            ))}
          </div>
        ) : (
          <SkeletonRows rows={3} />
        )}
      </Panel>
    </div>
  )
}

function Ratings({ rows }: { rows: Board['ratings'] }) {
  const { t, f } = useI18n()
  const p = t.puzzles
  const { me } = useAuth()
  if (rows.length === 0) return <EmptyState icon={<Puzzle />} title={p.noRatings} />
  return (
    <table className="w-full text-[0.9375rem]">
      <caption className="sr-only">{p.ratingsCaption}</caption>
      <thead>
        <tr className="text-left text-[0.8125rem] text-muted">
          <th scope="col" className="w-10 px-3 py-3 font-medium sm:w-12 sm:px-5">#</th>
          <th scope="col" className="py-3 font-medium">{p.player}</th>
          <th scope="col" className="px-3 py-3 text-right font-medium">{t.leaderboard.rating}</th>
          <th scope="col" className="px-3 py-3 text-right font-medium sm:px-5">{p.solvedShort}</th>
        </tr>
      </thead>
      <tbody>
        {rows.map((r, i) => (
          <tr key={r.player.id} className={cn('border-t border-line', r.player.id === me?.id && 'bg-accent-soft/50')}>
            <td className={cn('px-3 py-3 font-display font-semibold tabular-nums sm:px-5', i === 0 ? 'text-accent' : 'text-faint')}>{i + 1}</td>
            <td className="w-full max-w-0 py-3">
              <Link to={`/players/${r.player.username}`} className="flex min-w-[8rem] items-center gap-3 hover:text-accent">
                <Avatar name={r.player.realName} seed={r.player.username} size="sm" />
                <PlayerName name={r.player.realName} fit="clamp" nickname="below" className="font-medium" />
              </Link>
            </td>
            <td className="px-3 py-3 text-right">
              <Rating value={r.rating} provisional={r.provisional} className="font-display text-lg font-semibold" />
              <span className="block text-[0.75rem] text-faint tabular-nums">±{r.rd}</span>
            </td>
            <td className="px-3 py-3 text-right text-muted tabular-nums sm:px-5">
              {r.attempts > 0 ? f.pct(r.solved / r.attempts) : '–'}
              <span className="block text-[0.75rem] text-faint">
                {r.solved}/{r.attempts}
              </span>
            </td>
          </tr>
        ))}
      </tbody>
    </table>
  )
}

function RushBests({ mode, entries }: { mode: RushMode; entries: Board['rush'][number]['entries'] }) {
  const p = useI18n().t.puzzles
  const { me } = useAuth()
  const id = useId()
  return (
    <section aria-labelledby={id} className="bg-surface px-5 pt-3 pb-4">
      <h3 id={id} className="mb-2 text-sm font-medium text-muted">
        {p.modes[mode]}
      </h3>
      {entries.length === 0 ? (
        <p className="text-[0.9375rem] text-faint">{p.noRush}</p>
      ) : (
        <ol aria-label={p.modes[mode]} className="flex flex-col gap-1">
          {entries.map((e, i) => (
            <li key={e.player.id} className={cn('-mx-2 flex items-center gap-2.5 rounded-control px-2 py-1.5', e.player.id === me?.id && 'bg-accent-soft/50')}>
              <span className={cn('w-4 text-right font-display text-sm font-semibold tabular-nums', i === 0 ? 'text-accent' : 'text-faint')}>{i + 1}</span>
              <Avatar name={e.player.realName} seed={e.player.username} size="sm" />
              <PlayerName name={e.player.realName} fit="line" nickname="hide" className="flex-1" />
              <span className="shrink-0 font-display text-lg font-semibold tabular-nums">{e.score}</span>
            </li>
          ))}
        </ol>
      )}
    </section>
  )
}
