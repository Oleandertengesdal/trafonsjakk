// The top of a game review: both players' accuracy (and "played like"), how many moves of each class each
// played, and the key moments of the game to jump to.
import { useId, useState, type ReactNode } from 'react'
import { useQuery } from '@tanstack/react-query'
import { ChevronDown } from 'lucide-react'
import { analysisApi } from '../../api/endpoints'
import type { Calibration } from '../../api/types'
import { playedLike, type GameReview, type SideSummary } from '../../chess/analysis'
import { MOVE_CLASSES, type MoveClass } from '../../chess/classify'
import { keyMoments } from '../../chess/reviewMoments'
import { useI18n } from '../../i18n/I18nProvider'
import { cn } from '../../lib/cn'
import { Avatar } from './Avatar'
import { MoveBadge } from './MoveBadge'
import { PlayerName } from './PlayerName'
import { numbered } from './coachText'

/** Shown even at zero: the classes people look for. The rest only when someone played one. */
const ALWAYS: readonly MoveClass[] = ['brilliant', 'great', 'best', 'excellent', 'good', 'inaccuracy', 'mistake', 'miss', 'blunder']
/** The good half of the table, on wide screens. */
const GOOD: readonly MoveClass[] = ['brilliant', 'great', 'best', 'excellent', 'good', 'book']

export interface SummaryPlayer {
  name: string
  seed: string
}

export function ReviewSummary({
  review,
  white,
  black,
  split,
  footer,
}: {
  review: GameReview
  white: SummaryPlayer
  black: SummaryPlayer
  /** Wide screens: the table of classes in two halves side by side (good moves, bad moves). Phones: one table. */
  split: boolean
  footer?: ReactNode
}) {
  const { t } = useI18n()
  const a = t.analysis
  const r = t.review
  // Folded at first, so the board is the first thing you see
  const [open, setOpen] = useState(false)
  const tableId = useId()
  const calibration = useQuery({ queryKey: ['analysisCalibration'], queryFn: analysisApi.calibration, staleTime: 10 * 60_000 })
  const fitted: Calibration | undefined = calibration.data?.slope != null ? calibration.data : undefined
  const sides = [
    { player: white, side: review.white, colour: t.common.white, rating: playedLike(review.white, fitted) },
    { player: black, side: review.black, colour: t.common.black, rating: playedLike(review.black, fitted) },
  ]
  const rows = MOVE_CLASSES.filter((k) => ALWAYS.includes(k) || review.white.classes[k] + review.black.classes[k] > 0)

  return (
    <section aria-label={r.title} data-testid="review-summary" className="rounded-panel border border-line bg-surface px-4 pt-3.5 pb-3 shadow-panel">
      <div className="grid grid-cols-2 items-center gap-2 sm:grid-cols-[minmax(0,1fr)_auto_minmax(0,1fr)]">
        <Accuracy {...sides[0]} alignEnd={false} />
        <span aria-hidden className="hidden text-[0.75rem] text-faint sm:inline">
          {r.accuracy}
        </span>
        <Accuracy {...sides[1]} alignEnd />
      </div>

      <button
        type="button"
        aria-expanded={open}
        aria-controls={tableId}
        onClick={() => setOpen((o) => !o)}
        className="tap mt-2.5 -mx-1 flex w-[calc(100%+0.5rem)] items-center justify-center gap-1.5 rounded-control px-1 py-1.5 text-[0.8125rem] font-medium text-muted hover:bg-raised hover:text-ink"
      >
        {open ? r.hideDetails : r.showDetails}
        <ChevronDown aria-hidden className={cn('size-4 transition-transform duration-(--dur-base) ease-standard', open && 'rotate-180')} />
      </button>

      {open && (
        <div id={tableId} className={cn('mt-1 animate-fade-in', split && 'grid grid-cols-2 gap-x-8')}>
          {split ? (
            <>
              <ClassTable review={review} white={white} black={black} kinds={rows.filter((k) => GOOD.includes(k))} caption={r.detailsGood} />
              <ClassTable review={review} white={white} black={black} kinds={rows.filter((k) => !GOOD.includes(k))} caption={r.detailsBad} />
            </>
          ) : (
            <ClassTable review={review} white={white} black={black} kinds={rows} caption={r.details} />
          )}
        </div>
      )}

      {sides.some((s) => s.rating !== null) && open && (
        <p className="mt-2 text-[0.75rem] text-muted">{fitted ? a.playedLikeGroupNote(fitted.samples) : a.playedLikeNote}</p>
      )}
      {open && (
        <p className="mt-1.5 text-[0.75rem] text-faint">
          {a.accuracy}. {a.credit},{' '}
          <a href="https://github.com/official-stockfish/Stockfish" target="_blank" rel="noreferrer" className="underline hover:text-accent">
            {a.source}
          </a>
          .
        </p>
      )}
      {footer}
    </section>
  )
}

function Accuracy({
  player,
  side,
  colour,
  rating,
  alignEnd,
}: {
  player: SummaryPlayer
  side: SideSummary
  colour: string
  rating: number | null
  alignEnd: boolean
}) {
  const { t, f } = useI18n()
  const r = t.review
  return (
    <div data-testid="summary-player" className={cn('flex min-w-0 items-center gap-2', alignEnd && 'flex-row-reverse text-right')}>
      <Avatar name={player.name} seed={player.seed} size="md" />
      <div className="min-w-0 flex-1">
        <p className="text-[0.8125rem] leading-tight text-muted">
          <PlayerName name={player.name} fit="line" nickname="hide" className="font-medium text-ink" />
          <span className="sr-only">, {colour}</span>
        </p>
        <p className="mt-0.5 leading-none whitespace-nowrap" title={r.accuracy}>
          <span className="sr-only">{r.accuracy} </span>
          <span className="font-display text-[1.75rem] font-bold tracking-[-0.02em] tabular-nums">{f.decimal1(side.accuracy)}</span>
          <span aria-hidden className="ml-0.5 font-display text-sm font-semibold text-muted">
            %
          </span>
          <span className="sr-only">%</span>
        </p>
        {rating !== null && (
          // "≈1550" (the note under the table says what it is); in words for screen readers and the tooltip
          <p className="mt-1 text-[0.75rem] whitespace-nowrap text-muted tabular-nums" title={r.playedLike(rating)}>
            <span className="sr-only">{r.playedLike(rating)}</span>
            <span aria-hidden>≈{rating}</span>
          </p>
        )}
      </div>
    </div>
  )
}

function ClassTable({
  review,
  white,
  black,
  kinds,
  caption,
}: {
  review: GameReview
  white: SummaryPlayer
  black: SummaryPlayer
  kinds: readonly MoveClass[]
  caption: string
}) {
  const r = useI18n().t.review
  return (
    <table className="w-full table-fixed self-start text-sm">
      <caption className="sr-only">{caption}</caption>
      <colgroup>
        <col className="w-[22%]" />
        <col />
        <col className="w-[22%]" />
      </colgroup>
      <thead className="sr-only">
        <tr>
          <th scope="col">{white.name}</th>
          <th scope="col">{r.details}</th>
          <th scope="col">{black.name}</th>
        </tr>
      </thead>
      <tbody>
        {kinds.map((k) => (
          <tr key={k} data-class={k} className="border-t border-line/70">
            <Count n={review.white.classes[k]} />
            <th scope="row" className="py-1.5 font-normal">
              <span className="flex items-center justify-center gap-2">
                <MoveBadge kind={k} className="size-4.5" />
                <span className="min-w-[6.5rem] text-left text-ink">{r.classes[k]}</span>
              </span>
            </th>
            <Count n={review.black.classes[k]} />
          </tr>
        ))}
      </tbody>
    </table>
  )
}

function Count({ n }: { n: number }) {
  return <td className={cn('py-1.5 text-center font-display text-base font-semibold tabular-nums', n === 0 && 'font-normal text-faint')}>{n}</td>
}

/** The biggest swings of the game, as a list to jump to. */
export function KeyMoments({ review, ply, onGo }: { review: GameReview; ply: number; onGo: (ply: number) => void }) {
  const { t, f } = useI18n()
  const r = t.review
  const moments = keyMoments(review)
  return (
    <section aria-labelledby="key-moments" className="flex flex-col gap-1.5">
      <h3 id="key-moments" className="font-display text-[0.9375rem] font-semibold tracking-[-0.01em]">
        {r.keyMoments}
      </h3>
      {moments.length === 0 ? (
        <p className="text-[0.875rem] text-muted">{r.keyMomentsNone}</p>
      ) : (
        <ol className="-mx-1.5 flex flex-col">
          {moments.map((m) => {
            const kind = m.kind!
            const errorish = kind !== 'brilliant' && kind !== 'great'
            return (
              <li key={m.ply}>
                <button
                  type="button"
                  aria-current={m.ply === ply ? 'true' : undefined}
                  onClick={() => onGo(m.ply)}
                  className={cn('row flex w-full items-center gap-2.5 rounded-[8px] px-1.5 py-1.5 text-left', m.ply === ply && 'bg-raised')}
                >
                  <MoveBadge kind={kind} className="size-5" />
                  <span className="font-mono text-sm font-medium whitespace-nowrap">{numbered(m.ply, m.san)}</span>
                  <span className="min-w-0 flex-1 truncate text-[0.8125rem] text-muted">{r.classes[kind]}</span>
                  {errorish && (
                    <span className="shrink-0 text-[0.8125rem] text-faint tabular-nums" title={r.swing(f.pct(m.winBefore / 100), f.pct(m.winAfter / 100))}>
                      <span className="sr-only">{r.winningChance} </span>
                      {f.pct(m.winBefore / 100)} → {f.pct(m.winAfter / 100)}
                    </span>
                  )}
                </button>
              </li>
            )
          })}
        </ol>
      )}
    </section>
  )
}
