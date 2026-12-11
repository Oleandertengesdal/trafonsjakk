// The board for playing an online game: tap or drag your pieces, with the legal squares marked and the
// pieces to choose from on promotion. While the opponent thinks (clock games) you can line up premoves:
// the page passes the position with them played, so they show where they will go. The server checks
// every move again; this only stops obvious mistakes.
// Loaded lazily: it pulls in chess.js and the board, which most pages don't need.
import { Chess, type Square } from 'chess.js'
import { memo, useCallback, useMemo, useState } from 'react'
import { Chessboard } from 'react-chessboard'
import type { Colour } from '../../api/types'
import { premoveTargets, type Premove } from '../../chess/premove'
import { usePieceMotion } from './pieceMotion'
import { PromotionPicker, type Promotion } from './PromotionPicker'

export interface PlayBoardProps {
  fen: string
  orientation: Colour
  /** The colour you may move, when it's your turn; null to only watch. */
  movable: Colour | null
  /** "e2e4": highlighted. */
  lastMove: string | null
  /** A legal move was made on the board: "e2e4" / "e7e8q", and the position after it. */
  onMove: (uci: string, fenAfter: string) => void
  /** Your colour while the opponent is thinking in a clock game: you may line up premoves. */
  premovable?: Colour | null
  /** The premoves lined up (already played in {@code fen}), marked in blue. */
  premoves?: readonly Premove[]
  /** Another premove; return whether it was taken (there's a limit). */
  onPremove?: (from: string, to: string) => boolean
  onCancelPremove?: () => void
  /** Squares to colour: a hint, a right move, a wrong one (puzzles). */
  marks?: Readonly<Record<string, Mark>>
}

export type Mark = 'hint' | 'right' | 'wrong'
const markStyle: Record<Mark, React.CSSProperties> = {
  hint: { backgroundColor: 'rgb(64 110 170 / 0.45)' },
  right: { backgroundColor: 'rgb(84 150 84 / 0.55)' },
  wrong: { backgroundColor: 'rgb(200 60 50 / 0.55)' },
}
const NO_MARKS: Readonly<Record<string, Mark>> = {}

const NO_PREMOVES: readonly Premove[] = []

const highlight = { backgroundColor: 'rgb(226 177 74 / 0.5)' }
const selectedStyle = { boxShadow: 'inset 0 0 0 3px rgb(31 41 51 / 0.55)' }
const premoveStyle = { backgroundColor: 'rgb(64 110 170 / 0.5)' }

function PlayBoard({ fen, orientation, movable, lastMove, onMove, premovable = null, premoves = NO_PREMOVES, onPremove, onCancelPremove, marks = NO_MARKS }: PlayBoardProps) {
  const chess = useMemo(() => new Chess(fen), [fen])
  const turn: Colour = chess.turn() === 'w' ? 'WHITE' : 'BLACK'
  const canMove = movable !== null && movable === turn && !chess.isGameOver()
  // The opponent is thinking: our pieces can line up a premove
  const premoving = !canMove && premovable !== null && premovable !== turn && !chess.isGameOver()
  const myColour = premovable === 'WHITE' ? 'w' : 'b'
  const [selected, setSelected] = useState<{ fen: string; square: Square } | null>(null)
  const [promotion, setPromotion] = useState<{ fen: string; from: Square; to: Square } | null>(null)
  // A selection belongs to the position it was made in
  const sel = selected?.fen === fen ? selected.square : null
  const pendingPromotion = promotion?.fen === fen ? promotion : null
  const cancelPromotion = useCallback(() => setPromotion(null), [])
  const premoveSquares = useMemo(() => new Set(premoves.flatMap((p) => [p.from, p.to])), [premoves])
  const boardOrientation = orientation === 'WHITE' ? 'white' : 'black'
  const motion = usePieceMotion(fen, boardOrientation)

  const targets = useMemo(() => {
    if (!sel) return new Set<string>()
    if (premoving) return premoveTargets(fen, sel)
    return new Set<string>(chess.moves({ square: sel, verbose: true }).map((mv) => mv.to))
  }, [chess, fen, sel, premoving])

  function setPremove(from: Square, to: Square): boolean {
    if (from === to || !premoveTargets(fen, from).has(to)) return false
    setSelected(null)
    // Taken: the page shows the piece on its new square
    return onPremove?.(from, to) ?? false
  }

  function tryMove(from: Square, to: Square, piece?: Promotion): boolean {
    if (!canMove) return false
    const candidates = chess.moves({ square: from, verbose: true }).filter((mv) => mv.to === to)
    if (candidates.length === 0) return false
    if (!piece && candidates.some((mv) => mv.promotion)) {
      setPromotion({ fen, from, to })
      setSelected(null)
      return false
    }
    const move = candidates.find((mv) => !mv.promotion || mv.promotion === piece)
    if (!move) return false
    const after = new Chess(fen)
    after.move({ from, to, promotion: move.promotion })
    setSelected(null)
    setPromotion(null)
    onMove(`${from}${to}${move.promotion ?? ''}`, after.fen())
    return true
  }

  function onSquareClick(square: Square) {
    if (premoving) {
      if (sel && targets.has(square)) {
        setPremove(sel, square)
        return
      }
      const piece = chess.get(square)
      if (piece && piece.color === myColour && square !== sel) {
        setSelected({ fen, square })
      } else {
        setSelected(null)
        if (premoves.length > 0) onCancelPremove?.()
      }
      return
    }
    if (!canMove) return
    setPromotion(null)
    if (sel && targets.has(square)) {
      tryMove(sel, square)
      return
    }
    const piece = chess.get(square)
    setSelected(piece && piece.color === chess.turn() && square !== sel ? { fen, square } : null)
  }

  const squareStyles: Record<string, React.CSSProperties> = {}
  if (lastMove) {
    squareStyles[lastMove.slice(0, 2)] = highlight
    squareStyles[lastMove.slice(2, 4)] = highlight
  }
  for (const sq of premoveSquares) squareStyles[sq] = premoveStyle
  for (const [sq, mark] of Object.entries(marks)) squareStyles[sq] = markStyle[mark]
  if (sel) squareStyles[sel] = { ...squareStyles[sel], ...selectedStyle }

  return (
    <div className="relative">
      <div className="overflow-hidden rounded-control border border-line">
        <Chessboard
          options={{
            id: 'play-board',
            position: fen,
            boardOrientation,
            allowDragging: canMove || premoving,
            allowDrawingArrows: true,
            ...motion.options,
            lightSquareStyle: { backgroundColor: '#f3e6d0' },
            darkSquareStyle: { backgroundColor: '#b86a58' },
            canDragPiece: ({ piece }) => (canMove && piece.pieceType[0] === chess.turn()) || (premoving && piece.pieceType[0] === myColour),
            onSquareClick: ({ square }) => onSquareClick(square as Square),
            onPieceDrop: ({ sourceSquare, targetSquare }) => {
              if (!targetSquare) return false
              const taken = premoving ? setPremove(sourceSquare as Square, targetSquare as Square) : tryMove(sourceSquare as Square, targetSquare as Square)
              // Already on its square: it doesn't slide there again
              if (taken) motion.dropped(sourceSquare, targetSquare)
              return taken
            },
            // With a squareRenderer the board ignores squareStyles, so the highlights go on here
            squareRenderer: ({ square, children }) => (
              <div
                className="board-square relative size-full"
                style={squareStyles[square]}
                data-last-move={lastMove?.includes(square) || undefined}
                data-premove={premoveSquares.has(square) || undefined}
                data-mark={marks[square]}
                data-legal-target={targets.has(square) || undefined}
              >
                {children}
                {targets.has(square) && (
                  <span aria-hidden className="pointer-events-none absolute top-1/2 left-1/2 size-[28%] -translate-1/2 rounded-full bg-[rgb(31_41_51/0.35)]" />
                )}
              </div>
            ),
          }}
        />
      </div>
      {pendingPromotion && (
        <PromotionPicker
          square={pendingPromotion.to}
          colour={chess.turn()}
          orientation={orientation === 'WHITE' ? 'white' : 'black'}
          onPick={(piece) => tryMove(pendingPromotion.from, pendingPromotion.to, piece)}
          onCancel={cancelPromotion}
        />
      )}
    </div>
  )
}

export default memo(PlayBoard)
