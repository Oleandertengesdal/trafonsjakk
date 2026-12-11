// The coach: what the review says about the move on the board, in a sentence or two ("Bxf7+ is a blunder.
// It gives away the bishop. Best was Nf3."), with ways to see the better move and to jump between mistakes.
// The sentences are announced politely while stepping through the game.
import { ChevronLeft, ChevronRight, MoveUpRight, Play } from 'lucide-react'
import type { GameReview } from '../../chess/analysis'
import { nextError } from '../../chess/reviewMoments'
import { useI18n } from '../../i18n/I18nProvider'
import { cn } from '../../lib/cn'
import { Button } from '../ui/Button'
import { coachText, numbered } from './coachText'
import { MoveBadge } from './MoveBadge'
import { CLASS_COLOUR } from './moveClass'

export function ReviewCoach({
  review,
  ply,
  showingBest,
  onToggleBest,
  onPlayLine,
  lineBusy,
  onGo,
}: {
  review: GameReview
  /** The move on the board (0: the start). */
  ply: number
  showingBest: boolean
  onToggleBest: () => void
  /** Plays the engine's line from before the move; null when it can't (no engine, or nothing better). */
  onPlayLine: (() => void) | null
  lineBusy: boolean
  onGo: (ply: number) => void
}) {
  const { t, f } = useI18n()
  const r = t.review
  const m = ply > 0 ? review.moves[ply - 1] : undefined
  const text = m ? coachText(m, review.moves[ply - 2], t, f.decimal1) : null
  const kind = m?.kind ?? null
  const prev = nextError(review, ply, -1)
  const next = nextError(review, ply, 1)
  const better = !!m?.analysed && !!m.bestSan

  return (
    <section
      aria-label={r.coach}
      data-testid="coach"
      data-class={kind ?? undefined}
      className="rounded-panel border px-3.5 pt-3 pb-2.5 transition-colors duration-(--dur-base) ease-standard"
      style={{
        backgroundColor: kind ? `color-mix(in oklab, ${CLASS_COLOUR[kind]} 9%, var(--c-surface))` : 'var(--c-surface)',
        borderColor: kind ? `color-mix(in oklab, ${CLASS_COLOUR[kind]} 32%, var(--c-line))` : 'var(--c-line)',
      }}
    >
      <div aria-live="polite" aria-atomic="true" className="flex min-h-12 items-start gap-3">
        {kind && <MoveBadge key={ply} kind={kind} className="mt-0.5 size-9 animate-badge" />}
        <div className="min-w-0">
          {text ? (
            <>
              <p data-testid="coach-headline" className="font-display text-[1.0625rem] leading-snug font-semibold tracking-[-0.01em] text-ink">
                {text.headline}
              </p>
              <p data-testid="move-comment" className="mt-0.5 text-[0.9375rem] leading-snug text-muted">
                {text.detail}
              </p>
            </>
          ) : (
            <p data-testid="move-comment" className="text-[0.9375rem] leading-snug text-muted">
              {r.startHint}
            </p>
          )}
        </div>
      </div>
      <div className="mt-2.5 flex flex-wrap items-center gap-x-1.5 gap-y-2">
        {better && (
          <>
            <Button variant="secondary" size="sm" aria-pressed={showingBest} onClick={onToggleBest}>
              <MoveUpRight aria-hidden className="size-4" />
              {showingBest ? r.hideBest : r.showBest}
            </Button>
            {onPlayLine && (
              <Button variant="secondary" size="sm" loading={lineBusy} onClick={onPlayLine}>
                <Play aria-hidden className="size-3.5" />
                {r.playLine}
              </Button>
            )}
          </>
        )}
        <span className={cn('flex gap-1', better ? 'ml-auto' : '')}>
          <Button variant="ghost" size="sm" className="px-2" disabled={prev === null} onClick={() => prev !== null && onGo(prev)}>
            <ChevronLeft aria-hidden className="size-4" />
            <span>{r.prevError}</span>
          </Button>
          <Button variant="ghost" size="sm" className="px-2" disabled={next === null} onClick={() => next !== null && onGo(next)}>
            <span>{r.nextError}</span>
            <ChevronRight aria-hidden className="size-4" />
          </Button>
        </span>
      </div>
      {showingBest && m?.bestSan && (
        <p className="mt-1.5 text-[0.8125rem] text-muted" aria-live="polite">
          {r.showingBest(numbered(m.ply, m.bestSan))}
        </p>
      )}
    </section>
  )
}
