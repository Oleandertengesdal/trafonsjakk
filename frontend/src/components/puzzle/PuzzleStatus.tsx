import { Check, X } from 'lucide-react'
import type { Colour } from '../../api/types'
import { useI18n } from '../../i18n/I18nProvider'
import { cn } from '../../lib/cn'

/** Where you are in a puzzle: still to find the first move, on the right track, or done. */
export type Feedback = 'find' | 'good' | 'solved' | 'failed' | 'gaveUp'

/** A little square in the colour you play. */
export function SideSwatch({ side, className }: { side: Colour; className?: string }) {
  return (
    <span
      aria-hidden
      className={cn('inline-block size-4 shrink-0 rounded-[4px] ring-1 ring-faint/60', side === 'WHITE' ? 'bg-[#f6f1e7]' : 'bg-[#26282c]', className)}
    />
  )
}

/** The line above the buttons: whose move it is, and how your last move went. Read out as it changes. */
export function PuzzleStatus({ side, feedback, withHint = false }: { side: Colour; feedback: Feedback; withHint?: boolean }) {
  const p = useI18n().t.puzzles
  const text =
    feedback === 'find'
      ? p.find[side]
      : feedback === 'good'
        ? p.good
        : feedback === 'solved'
          ? withHint
            ? p.solvedWithHint
            : p.solved
          : feedback === 'failed'
            ? p.wrong
            : p.gaveUp
  const tone = feedback === 'solved' ? 'text-win' : feedback === 'failed' || feedback === 'gaveUp' ? 'text-loss' : 'text-ink'
  return (
    <p aria-live="polite" className={cn('flex min-h-7 items-center gap-2.5 font-display text-xl font-semibold', tone)}>
      {feedback === 'solved' ? (
        <Check aria-hidden className="size-5 shrink-0" />
      ) : feedback === 'failed' || feedback === 'gaveUp' ? (
        <X aria-hidden className="size-5 shrink-0" />
      ) : (
        <SideSwatch side={side} />
      )}
      <span>{text}</span>
    </p>
  )
}
