// The choice of piece when a pawn reaches the last rank, the way chess sites do it: the four pieces in
// a column over the promotion square, queen nearest the edge, the rest of the board dimmed. Goes inside
// the board's (relatively positioned) wrapper.
import { useEffect, useRef } from 'react'
import { defaultPieces } from 'react-chessboard'
import { X } from 'lucide-react'
import { useI18n } from '../../i18n/I18nProvider'

export type Promotion = 'q' | 'r' | 'b' | 'n'

export interface PromotionPickerProps {
  /** Where the pawn lands: "b8". */
  square: string
  /** Whose pawn: "w" or "b". */
  colour: 'w' | 'b'
  /** Which side of the board is at the bottom. */
  orientation: 'white' | 'black'
  onPick: (piece: Promotion) => void
  onCancel: () => void
}

const ORDER: Promotion[] = ['q', 'n', 'r', 'b']

export function PromotionPicker({ square, colour, orientation, onPick, onCancel }: PromotionPickerProps) {
  const m = useI18n().t.moves
  const first = useRef<HTMLButtonElement>(null)
  const file = 'abcdefgh'.indexOf(square[0])
  const column = orientation === 'white' ? file : 7 - file
  const rank = Number(square[1])
  const atTop = orientation === 'white' ? rank === 8 : rank === 1
  const names: Record<Promotion, string> = { q: m.queen, n: m.knight, r: m.rook, b: m.bishop }

  useEffect(() => {
    first.current?.focus()
    const onKey = (e: KeyboardEvent) => {
      if (e.key === 'Escape') onCancel()
    }
    window.addEventListener('keydown', onKey)
    return () => window.removeEventListener('keydown', onKey)
  }, [onCancel])

  return (
    <div role="group" aria-label={m.promoteTo} className="absolute inset-0 z-20">
      <div data-promotion-backdrop aria-hidden className="absolute inset-0 rounded-control bg-[rgb(20_24_28/0.45)]" onClick={onCancel} />
      <div
        data-promotion-column
        data-edge={atTop ? 'top' : 'bottom'}
        style={{ left: `${column * 12.5}%` }}
        className={`absolute flex w-[12.5%] overflow-hidden rounded-[6px] bg-surface shadow-xl ring-1 ring-line ${atTop ? 'top-0 flex-col' : 'bottom-0 flex-col-reverse'}`}
      >
        {ORDER.map((p, i) => {
          const piece = `${colour}${p.toUpperCase()}`
          return (
            <button
              key={p}
              ref={i === 0 ? first : undefined}
              type="button"
              data-piece={piece}
              aria-label={names[p]}
              title={names[p]}
              onClick={() => onPick(p)}
              className="aspect-square w-full p-[6%] transition-colors hover:bg-accent-soft focus-visible:bg-accent-soft focus-visible:outline-none"
            >
              {defaultPieces[piece]?.({ svgStyle: { width: '100%', height: '100%' } })}
            </button>
          )
        })}
        <button
          type="button"
          aria-label={m.cancelPromotion}
          title={m.cancelPromotion}
          onClick={onCancel}
          className="flex h-7 w-full items-center justify-center bg-raised text-muted transition-colors hover:text-ink"
        >
          <X aria-hidden className="size-4" />
        </button>
      </div>
    </div>
  )
}
