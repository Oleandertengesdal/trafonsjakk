import { Link } from 'react-router'
import { useQuery } from '@tanstack/react-query'
import { ChevronRight, Puzzle } from 'lucide-react'
import { puzzlesApi } from '../../api/endpoints'
import { useI18n } from '../../i18n/I18nProvider'
import { Skeleton } from '../ui/Skeleton'
import { formatSeconds } from './puzzleText'
import { puzzleKeys } from './useReportAttempt'

/** The home page's way in to puzzles (a phone's bottom bar has no room for them): today's puzzle. */
export function DailyPuzzleCard() {
  const p = useI18n().t.puzzles
  const q = useQuery({ queryKey: puzzleKeys.daily, queryFn: puzzlesApi.daily })
  const d = q.data
  const line = !d ? null : d.mine?.solved ? p.homeSolved(formatSeconds(d.mine.seconds)) : d.mine ? p.mineFailed : p.homeOpen(d.solvedBy.length)
  // Done today: on to the trainer
  const to = d?.mine ? '/puzzles' : '/puzzles/daily'
  return (
    <Link
      to={to}
      className="group flex items-center gap-4 rounded-panel border border-line bg-surface px-5 py-4 transition-colors hover:border-faint"
    >
      <span className="grid size-11 shrink-0 place-items-center rounded-control bg-accent-soft text-accent">
        <Puzzle aria-hidden className="size-5.5" />
      </span>
      <span className="min-w-0 flex-1">
        <span className="block font-display text-[1.0625rem] font-semibold group-hover:text-accent">{p.dailyTitle}</span>
        {line ? <span className="block text-[0.875rem] text-muted">{line}</span> : q.isPending ? <Skeleton className="mt-1 h-4 w-40" /> : null}
      </span>
      <span className="hidden text-sm font-medium text-accent sm:inline">{d?.mine ? p.morePuzzles : p.homeGo}</span>
      <ChevronRight aria-hidden className="size-5 shrink-0 text-muted" />
    </Link>
  )
}
