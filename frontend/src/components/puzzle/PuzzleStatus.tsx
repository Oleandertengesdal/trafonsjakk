// The status under (or beside) the puzzle board: one place that always says what's going on, in two
// lines of fixed height so nothing below it jumps as the words change.
import { useEffect, useState, type ReactNode } from 'react'
import { ChessPawn, Eye, X } from 'lucide-react'
import type { Colour, PuzzleAttemptResult } from '../../api/types'
import { useI18n } from '../../i18n/I18nProvider'
import { cn } from '../../lib/cn'
import { useAnimatedNumber } from '../../lib/motion'
import { RatingDelta } from '../chess/ResultMark'
import { SuccessCheck } from '../ui/SuccessCheck'

/** A pawn in the colour you play: whose move it is. */
export function SidePawn({ side, className }: { side: Colour; className?: string }) {
  return (
    <span
      aria-hidden
      data-side={side}
      className={cn(
        'grid size-7 shrink-0 place-items-center rounded-full ring-1',
        // The pawn in your colour, on the other colour so it stands out in either theme
        side === 'WHITE' ? 'bg-[#3a3d43] text-[#f6f1e7] ring-white/15' : 'bg-[#efe6d6] text-[#26282c] ring-black/25',
        className,
      )}
    >
      <ChessPawn className="size-4.5" fill="currentColor" strokeWidth={1.5} />
    </span>
  )
}

/** What the status says. */
export type StatusKind = 'find' | 'good' | 'mistake' | 'solved' | 'solution'

export function PuzzleStatus({ kind, side, detail }: { kind: StatusKind; side: Colour; detail: ReactNode }) {
  const p = useI18n().t.puzzles
  const title = { find: p.yourTurn, good: p.good, mistake: p.notQuite, solved: p.solved, solution: p.solutionTitle }[kind]
  const tone = kind === 'solved' ? 'text-win' : kind === 'mistake' ? 'text-loss' : 'text-ink'
  return (
    <div className="flex items-center gap-3" data-status={kind}>
      {kind === 'solved' ? (
        <SuccessCheck className="text-[1.75rem] text-win" />
      ) : kind === 'mistake' ? (
        <span aria-hidden className="grid size-7 shrink-0 place-items-center rounded-full bg-loss text-white motion-safe:animate-pop">
          <X className="size-4.5" strokeWidth={3} />
        </span>
      ) : kind === 'solution' ? (
        <span aria-hidden className="grid size-7 shrink-0 place-items-center rounded-full bg-raised text-muted">
          <Eye className="size-4.5" />
        </span>
      ) : (
        <SidePawn side={side} />
      )}
      {/* Read out as it changes; both lines keep their height */}
      <p aria-live="polite" aria-atomic className="flex min-w-0 flex-col">
        <span className={cn('truncate font-display text-xl leading-7 font-semibold', tone)}>{title}</span>
        <span className="truncate text-[0.9375rem] leading-6 text-muted">{detail}</span>
      </p>
    </div>
  )
}

/** Your rating after the try that counted: counts from before to after, with the change beside it. */
export function RatingChange({ result }: { result: PuzzleAttemptResult }) {
  const p = useI18n().t.puzzles
  const [target, setTarget] = useState(result.before)
  useEffect(() => {
    const frame = requestAnimationFrame(() => setTarget(result.after))
    return () => cancelAnimationFrame(frame)
  }, [result.after])
  const shown = useAnimatedNumber(target)
  return (
    <span className="inline-flex items-baseline gap-2">
      <span className="font-medium text-ink tabular-nums">{p.ratingNow(shown)}</span>
      <RatingDelta before={result.before} after={result.after} className="inline-block text-[0.9375rem] font-semibold motion-safe:animate-pop" />
    </span>
  )
}
