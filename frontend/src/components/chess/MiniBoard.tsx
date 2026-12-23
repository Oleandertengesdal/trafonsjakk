// A small, still picture of a position (no interaction), for lists like "your move" on the home page. Same
// colours and pieces as the real board. When the position changes in place (a game being watched), the
// last-move squares fade to their new places (.board-square, --dur-base).
import { memo, useMemo } from 'react'
import { defaultPieces } from 'react-chessboard'
import type { Colour } from '../../api/types'
import { cn } from '../../lib/cn'
import { piecesOf } from './boardPieces'
import { DARK, DARK_MOVED, LIGHT, LIGHT_MOVED } from './boardStyle'

const FILES = 'abcdefgh'

export interface MiniBoardProps {
  fen: string
  /** The side at the bottom. */
  orientation: Colour
  lastMove?: string | null
  /** What it shows, for screen readers. */
  label: string
  className?: string
}

function MiniBoard({ fen, orientation, lastMove, label, className }: MiniBoardProps) {
  const placed = useMemo(() => piecesOf(fen), [fen])
  const squares: string[] = []
  for (let r = 0; r < 8; r++) {
    for (let f = 0; f < 8; f++) {
      squares.push(orientation === 'WHITE' ? `${FILES[f]}${8 - r}` : `${FILES[7 - f]}${r + 1}`)
    }
  }
  const marked = new Set(lastMove ? [lastMove.slice(0, 2), lastMove.slice(2, 4)] : [])
  return (
    <div role="img" aria-label={label} className={cn('grid aspect-square grid-cols-8 overflow-hidden rounded-[4px] shadow-sm', className)}>
      {squares.map((sq) => {
        const dark = (FILES.indexOf(sq[0]) + Number(sq[1])) % 2 === 0
        const piece = placed.get(sq)
        return (
          <div
            key={sq}
            data-square={sq}
            data-last-move={marked.has(sq) || undefined}
            style={{ backgroundColor: marked.has(sq) ? (dark ? DARK_MOVED : LIGHT_MOVED) : dark ? DARK : LIGHT }}
            className="board-square relative"
          >
            {piece && (
              <span data-piece={piece} className="absolute inset-0">
                {defaultPieces[piece]?.({ svgStyle: { width: '100%', height: '100%' } })}
              </span>
            )}
          </div>
        )
      })}
    </div>
  )
}

export default memo(MiniBoard)
