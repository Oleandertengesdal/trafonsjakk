// The daily puzzle: the same one for the whole group, who has solved it today and how fast.
import { useState } from 'react'
import { useQuery, useQueryClient } from '@tanstack/react-query'
import { puzzlesApi } from '../../api/endpoints'
import type { DailyPuzzle as Daily } from '../../api/types'
import { useAuth } from '../../auth/AuthProvider'
import { useI18n } from '../../i18n/I18nProvider'
import { cn } from '../../lib/cn'
import { Avatar } from '../chess/Avatar'
import { ErrorNotice } from '../ui/ErrorNotice'
import { Panel } from '../ui/Panel'
import { SkeletonRows } from '../ui/Skeleton'
import { PuzzleGrid, PuzzlePlaceholder } from './PuzzleGrid'
import { PuzzleSolver } from './PuzzleSolver'
import { formatSeconds } from './puzzleText'
import { puzzleKeys } from './useReportAttempt'
import { PlayerName } from '../chess/PlayerName'

export function DailyPuzzle() {
  const p = useI18n().t.puzzles
  const q = useQuery({ queryKey: puzzleKeys.daily, queryFn: puzzlesApi.daily })
  return (
    <section aria-labelledby="daily-title" className="flex flex-col gap-4">
      <div>
        <h2 id="daily-title" className="font-display text-xl font-semibold">
          {p.dailyTitle}
        </h2>
        <p className="text-[0.9375rem] text-muted">{p.dailyIntro}</p>
      </div>
      {q.data ? (
        <DailyView key={q.data.date} daily={q.data} />
      ) : (
        <PuzzleGrid side={<Panel title={p.solvedToday}>{q.isError ? null : <SkeletonRows rows={3} />}</Panel>}>
          {q.isError ? (
            <PuzzlePlaceholder
              panel={
                <Panel>
                  <ErrorNotice error={q.error} onRetry={() => void q.refetch()} />
                </Panel>
              }
            />
          ) : (
            <PuzzlePlaceholder />
          )}
        </PuzzleGrid>
      )}
    </section>
  )
}

function DailyView({ daily }: { daily: Daily }) {
  const p = useI18n().t.puzzles
  const qc = useQueryClient()
  // Whether you had done it when you came: then this is just for fun (the page refreshes after your try)
  const [earlier] = useState(daily.mine)
  // Only a first try at a puzzle ever is rated: one you met in the trainer before is practice here
  const [rated] = useState(daily.rated && daily.mine === null)
  const note = earlier ? (
    <>
      <p>{earlier.solved ? p.mineSolved(formatSeconds(earlier.seconds)) : p.mineFailed}</p>
      <p>{p.againForFun}</p>
    </>
  ) : (
    !rated && <p>{p.dailySeenBefore}</p>
  )
  return (
    <PuzzleGrid side={<SolvedBy daily={daily} />}>
      <PuzzleSolver
        key={daily.puzzle.id}
        puzzle={daily.puzzle}
        rated={rated}
        note={note}
        moreTo="/puzzles"
        onReported={() => {
          void qc.invalidateQueries({ queryKey: puzzleKeys.daily })
        }}
      />
    </PuzzleGrid>
  )
}

function SolvedBy({ daily }: { daily: Daily }) {
  const p = useI18n().t.puzzles
  const { me } = useAuth()
  return (
    <Panel title={p.solvedToday}>
      {daily.solvedBy.length === 0 ? (
        <p className="px-5 pt-1 pb-5 text-[0.9375rem] text-muted">{p.nobodyYet}</p>
      ) : (
        <ol aria-label={p.solvedToday} className="px-2 pb-3">
          {daily.solvedBy.map((s, i) => {
            const mine = s.player.id === me?.id
            return (
              <li key={s.player.id} className={cn('flex items-center gap-3 rounded-control px-3 py-2', mine && 'bg-accent-soft/60')}>
                <span className={cn('w-5 text-right font-display font-semibold tabular-nums', i === 0 ? 'text-gold' : 'text-faint')}>{i + 1}</span>
                <Avatar name={s.player.realName} seed={s.player.username} size="sm" />
                <span className="flex min-w-0 flex-1 items-baseline gap-1.5 font-medium">
                  <PlayerName name={s.player.realName} fit="clamp" />
                  {mine && <span className="shrink-0 text-sm font-normal text-muted">({p.you})</span>}
                </span>
                <span className="shrink-0 text-[0.9375rem] text-muted tabular-nums">{formatSeconds(s.seconds)}</span>
              </li>
            )
          })}
        </ol>
      )}
    </Panel>
  )
}
