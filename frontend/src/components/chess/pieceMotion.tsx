// How pieces move on our react-chessboard boards. The board's own animation is off: it starts its clock in
// one render and its CSS transition a render or two later, then swaps the piece onto its square when the
// clock runs out, so on a busy page (an engine thinking, a slow phone) a piece slid part of the way and then
// jumped. Here the board puts the piece on its new square straight away, and the piece, in the same frame,
// slides there from where it was (the Web Animations API, on the compositor): always the whole way, always
// --dur-base. A piece you dragged is already there and doesn't move again; the others of that move do (the
// rook when you castle). With reduced motion nothing slides.
import { useLayoutEffect, useState, type CSSProperties } from 'react'
import { defaultPieces, fenStringToPositionObject, getPositionUpdates, getPromotionUpdates, type PieceRenderObject } from 'react-chessboard'
import { useReducedMotion } from '../../lib/motion'
import { MovingPiece } from './MovingPiece'

const START = 'rnbqkbnr/pppppppp/8/8/8/8/PPPPPPPP/RNBQKBNR w KQkq - 0 1'
/** A move the board never got to show (it didn't redraw) is forgotten after this long. */
const STALE_MS = 1000

/** Where a piece that just arrived on a square came from, in squares to the right and down on the screen. */
interface Arrival {
  type: string
  x: number
  y: number
  at: number
}

const file = (square: string) => square.charCodeAt(0) - 97
const rank = (square: string) => Number(square.slice(1))
const placement = (fen: string) => fenStringToPositionObject(fen === 'start' ? START : fen, 8, 8)

/**
 * One board's moves: which pieces should slide onto their squares, and from where. The board's component
 * tells it each new position (`show`, in a layout effect, before the board has moved the pieces); a piece
 * asks (`take`) when it lands on its square.
 */
export class PieceMotion {
  private fen: string | null = null
  private arrivals = new Map<string, Arrival>()
  private drop: { from: string; to: string } | null = null

  /** The pieces for the board's `pieces` option: the usual ones, each able to slide in. Made once per board. */
  readonly pieces: PieceRenderObject = Object.fromEntries(
    Object.keys(defaultPieces).map((type) => [
      type,
      (props?: { square?: string; svgStyle?: CSSProperties }) => <MovingPiece motion={this} type={type} square={props?.square} svgStyle={props?.svgStyle} />,
    ]),
  )

  /** A piece was dropped on its square by hand: when the position comes, it's already there. */
  dropped(from: string, to: string) {
    this.drop = { from, to }
  }

  /** The position the board is about to show. */
  show(fen: string, orientation: 'white' | 'black', animate: boolean) {
    const before = this.fen
    if (before === fen) return
    this.fen = fen
    this.arrivals.clear()
    const drop = this.drop
    this.drop = null
    if (!animate || before === null) return
    const old = placement(before)
    const now = placement(fen)
    let moves = getPositionUpdates(old, now, 8, orientation)
    if (Object.keys(moves).length === 0) moves = getPromotionUpdates(old, now, 8, 8)
    const flip = orientation === 'white' ? 1 : -1
    const at = performance.now()
    for (const [from, to] of Object.entries(moves)) {
      if (drop && drop.from === from && drop.to === to) continue
      const piece = now[to]
      if (!piece) continue
      this.arrivals.set(to, { type: piece.pieceType, x: (file(from) - file(to)) * flip, y: (rank(to) - rank(from)) * flip, at })
    }
  }

  /** The piece of `type` now on `square`, if it just moved there: where it came from (once). */
  take(square: string, type: string): { x: number; y: number } | null {
    const arrival = this.arrivals.get(square)
    if (!arrival || arrival.type !== type) return null
    this.arrivals.delete(square)
    return performance.now() - arrival.at < STALE_MS ? arrival : null
  }
}

/** react-chessboard's own animation, off: the pieces move themselves (above). */
const BOARD_OPTIONS = { showAnimations: false, animationDurationInMs: 0 } as const

export interface BoardMotion {
  /** For the board's options: its own animation off, and pieces that slide. */
  options: typeof BOARD_OPTIONS & { pieces: PieceRenderObject }
  /** The board's onPieceDrop took a drop (returned true). */
  dropped: (from: string, to: string) => void
}

/**
 * Pieces that slide to their new squares when `fen` changes (not when you drop one there), for a
 * react-chessboard board: spread `options` into its options, and call `dropped` when a drop was taken.
 */
export function usePieceMotion(fen: string, orientation: 'white' | 'black'): BoardMotion {
  const reduced = useReducedMotion()
  const [motion] = useState(() => new PieceMotion())
  const [api] = useState<BoardMotion>(() => ({ options: { ...BOARD_OPTIONS, pieces: motion.pieces }, dropped: (from: string, to: string) => motion.dropped(from, to) }))
  // Before the board's own effect puts the pieces on their new squares
  useLayoutEffect(() => motion.show(fen, orientation, !reduced), [motion, fen, orientation, reduced])
  return api
}

