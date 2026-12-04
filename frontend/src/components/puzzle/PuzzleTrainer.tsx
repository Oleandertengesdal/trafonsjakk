// The rated puzzle trainer: one puzzle after another near your rating, optionally of one theme.
import { useCallback, useEffect, useState } from 'react'
import { useQuery, useQueryClient } from '@tanstack/react-query'
import { puzzlesApi } from '../../api/endpoints'
import { ErrorNotice } from '../ui/ErrorNotice'
import { Panel } from '../ui/Panel'
import { PuzzleGrid, PuzzlePlaceholder } from './PuzzleGrid'
import { PuzzleSolver } from './PuzzleSolver'
import { PuzzleStatsPanel } from './PuzzleStatsPanel'
import { ThemeFilter } from './ThemeFilter'
import { puzzleKeys } from './useReportAttempt'

/** A puzzle, once fetched, stays the same until you move on (no refetching it from under you). */
const fixed = { staleTime: Infinity, refetchOnWindowFocus: false, refetchOnReconnect: false } as const

export function PuzzleTrainer() {
  const qc = useQueryClient()
  const [theme, setTheme] = useState('')
  // Every new puzzle is a new round: its own query, so the next one can be fetched ahead
  const [round, setRound] = useState(0)
  const fetchNext = (th: string) => () => puzzlesApi.next(th || undefined)
  const q = useQuery({ queryKey: puzzleKeys.next(theme, round), queryFn: fetchNext(theme), ...fixed })

  // Puzzles fetched for this visit aren't offered again on the next one
  useEffect(() => () => qc.removeQueries({ queryKey: ['puzzles', 'next'] }), [qc])

  const next = useCallback(() => setRound((n) => n + 1), [])
  // Once your try is saved the server won't give you this one again: fetch the next while you look
  const prefetch = () => void qc.prefetchQuery({ queryKey: puzzleKeys.next(theme, round + 1), queryFn: fetchNext(theme), ...fixed })

  const side = (
    <>
      <ThemeFilter
        value={theme}
        onChange={(th) => {
          setTheme(th)
          setRound((n) => n + 1)
          // Leaving a puzzle you've looked at counts as a miss on the server: show the new rating
          void qc.invalidateQueries({ queryKey: puzzleKeys.me })
        }}
      />
      <PuzzleStatsPanel />
    </>
  )

  return (
    <PuzzleGrid side={side}>
      {q.data ? (
        <PuzzleSolver key={`${round}-${q.data.id}`} puzzle={q.data} rated onNext={next} onReported={prefetch} />
      ) : q.isError ? (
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
  )
}
