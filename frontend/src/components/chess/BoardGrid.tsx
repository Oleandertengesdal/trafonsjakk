// The board for the keyboard and for screen readers: an invisible grid of the 64 squares on top of the drawn
// board (which is hidden from assistive technology; its drag-and-drop markup says nothing about chess). Each
// square says its name and what stands on it. One Tab stop for the whole board; the arrow keys go from square to
// square as they are on the screen, and Enter or Space does what a tap on the square does. Taps and drags go
// straight through it to the board underneath.
import { memo, useId, useMemo, useRef, useState, type KeyboardEvent } from 'react'
import { useI18n } from '../../i18n/I18nProvider'
import { cn } from '../../lib/cn'
import { piecesOf, type PieceCode } from './boardPieces'

const FILES = 'abcdefgh'
const NONE: ReadonlySet<string> = new Set()

export interface BoardGridProps {
  fen: string
  orientation: 'white' | 'black'
  /** "e2e4": its squares say so. */
  lastMove?: string | null
  /** Pieces can be moved now: squares can be chosen. Otherwise the board can only be read. */
  interactive?: boolean
  selected?: string | null
  /** Where the selected piece can go. */
  targets?: ReadonlySet<string>
  /** A square was chosen: the same as a tap on it. */
  onSquare?: (square: string) => void
  /** Esc, when there is something to take back (a selected piece, premoves). */
  onEscape?: (() => void) | null
}

export const BoardGrid = memo(function BoardGrid({ fen, orientation, lastMove, interactive = false, selected = null, targets = NONE, onSquare, onEscape }: BoardGridProps) {
  const b = useI18n().t.board
  const help = useId()
  const grid = useRef<HTMLDivElement>(null)
  const pieces = useMemo(() => piecesOf(fen), [fen])
  // The square the keyboard is on: at first the king's pawn of the side at the bottom
  const [at, setAt] = useState(orientation === 'white' ? 'e2' : 'e7')
  const rows = useMemo(() => {
    const files = orientation === 'white' ? [...FILES] : [...FILES].reverse()
    const ranks = orientation === 'white' ? [8, 7, 6, 5, 4, 3, 2, 1] : [1, 2, 3, 4, 5, 6, 7, 8]
    return ranks.map((r) => files.map((f) => `${f}${r}`))
  }, [orientation])

  function onKeyDown(e: KeyboardEvent) {
    if (e.altKey || e.ctrlKey || e.metaKey) return
    const row = rows.findIndex((r) => r.includes(at))
    const col = rows[row].indexOf(at)
    const step = { ArrowLeft: [0, -1], ArrowRight: [0, 1], ArrowUp: [-1, 0], ArrowDown: [1, 0], Home: [0, -col], End: [0, 7 - col] }[e.key]
    if (step) {
      const next = rows[row + step[0]]?.[col + step[1]] ?? at
      setAt(next)
      grid.current?.querySelector<HTMLElement>(`[data-cell="${next}"]`)?.focus()
    } else if (interactive && (e.key === 'Enter' || e.key === ' ')) {
      onSquare?.(at)
    } else if (interactive && onEscape && e.key === 'Escape') {
      onEscape()
    } else {
      return
    }
    // The keys were for the board: not also for the page (stepping through the game, the next puzzle, scrolling)
    e.preventDefault()
    e.stopPropagation()
  }

  function label(square: string) {
    const piece = pieces.get(square)
    return [
      square,
      piece ? b.pieces[piece] : b.empty,
      square === selected && b.selected,
      targets.has(square) && b.canGoHere,
      lastMove && (square === lastMove.slice(0, 2) || square === lastMove.slice(2, 4)) && b.lastMove,
    ]
      .filter(Boolean)
      .join(', ')
  }

  return (
    <>
      <div
        ref={grid}
        role="grid"
        aria-label={b.title}
        aria-describedby={interactive ? help : undefined}
        aria-readonly={!interactive}
        onKeyDown={onKeyDown}
        className="pointer-events-none absolute inset-0 z-10 grid grid-rows-8"
      >
        {rows.map((row) => (
          <div key={row[0]} role="row" className="grid grid-cols-8">
            {row.map((square) => (
              <div
                key={square}
                role="gridcell"
                data-cell={square}
                aria-label={label(square)}
                aria-selected={interactive ? square === selected : undefined}
                tabIndex={square === at ? 0 : -1}
                onFocus={() => setAt(square)}
                // Not from a mouse (it goes through to the board), but from a screen reader's "activate"
                onClick={() => interactive && onSquare?.(square)}
                className={cn('outline-none', 'focus-visible:shadow-[inset_0_0_0_3px_#1f2933,inset_0_0_0_5px_#fffcf7]')}
              />
            ))}
          </div>
        ))}
      </div>
      {interactive && (
        <p id={help} hidden>
          {b.help}
        </p>
      )}
    </>
  )
})

/** The opponent's (or anyone's) latest move, read out as it happens. */
export function MoveAnnouncer({ fen, lastMove }: { fen: string; lastMove: string | null }) {
  const b = useI18n().t.board
  const piece = lastMove ? piecesOf(fen).get(lastMove.slice(2, 4)) : undefined
  return (
    <p className="sr-only" aria-live="polite" data-move-announcer>
      {lastMove && piece ? b.moved(b.pieces[piece as PieceCode], lastMove.slice(0, 2), lastMove.slice(2, 4)) : ''}
    </p>
  )
}
