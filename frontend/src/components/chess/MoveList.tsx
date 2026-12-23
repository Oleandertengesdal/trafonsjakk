import { memo, useEffect, useRef } from 'react'
import type { GameReview } from '../../chess/analysis'
import { useI18n } from '../../i18n/I18nProvider'
import { cn } from '../../lib/cn'
import { MoveBadge } from './MoveBadge'

/**
 * The moves, two to a row; tap one to go there. Reviewed, each move has its class's badge (and the class in its
 * accessible name: "g4, blunder"). Only redraws when the move or the review change.
 */
export const MoveList = memo(function MoveList({
  sans,
  ply,
  review,
  onSelect,
}: {
  sans: string[]
  ply: number
  review: GameReview | null
  onSelect: (ply: number) => void
}) {
  const t = useI18n().t
  const listRef = useRef<HTMLOListElement>(null)
  useEffect(() => {
    const list = listRef.current
    const el = list?.querySelector<HTMLElement>('[aria-current="true"]')
    if (list && el && (el.offsetTop < list.scrollTop || el.offsetTop > list.scrollTop + list.clientHeight - el.offsetHeight)) {
      list.scrollTop = el.offsetTop - list.clientHeight / 2
    }
  }, [ply])
  const rows: { n: number; white: number; black: number | null }[] = []
  for (let i = 1; i <= sans.length; i += 2) rows.push({ n: (i + 1) / 2, white: i, black: i + 1 <= sans.length ? i + 1 : null })
  const move = (p: number) => {
    const kind = review?.moves[p - 1].kind ?? null
    return (
      <button
        type="button"
        onClick={() => onSelect(p)}
        aria-current={p === ply ? 'true' : undefined}
        aria-label={kind ? t.review.moveLabel(sans[p - 1], t.review.classes[kind]) : undefined}
        title={kind ? t.review.classes[kind] : undefined}
        className={cn(
          'focus-inset flex items-center justify-between gap-1 rounded px-1.5 py-0.5 text-left transition-colors duration-(--dur-quick)',
          p === ply ? 'bg-ink font-medium text-page' : 'hover:bg-raised',
        )}
      >
        <span className="min-w-0 truncate">{sans[p - 1]}</span>
        {kind && <MoveBadge kind={kind} ring={p === ply} className="size-3.5" />}
      </button>
    )
  }
  return (
    <ol
      ref={listRef}
      aria-label={t.moves.list}
      className="relative grid max-h-60 grid-cols-[auto_minmax(0,1fr)_minmax(0,1fr)] content-start gap-x-2 gap-y-0.5 overflow-y-auto font-mono text-sm tabular-nums"
    >
      {rows.map((r) => (
        <li key={r.n} className="col-span-3 grid grid-cols-subgrid items-center">
          <span className="pr-1 text-faint">{r.n}.</span>
          {move(r.white)}
          {r.black ? move(r.black) : <span />}
        </li>
      ))}
    </ol>
  )
})

