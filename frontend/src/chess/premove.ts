// Premoves: a move lined up during the opponent's turn and played the moment they have moved, if it's
// still legal then. Used in clock games, where a second matters.
import { Chess, type Square } from 'chess.js'

/** The position with the other side to move (and no en passant), so we can ask where our pieces could go. */
function flipped(fen: string): string {
  const parts = fen.split(' ')
  parts[1] = parts[1] === 'w' ? 'b' : 'w'
  parts[3] = '-'
  return parts.join(' ')
}

/**
 * Squares the piece on {@code square} could go to on our next move, judged from the position now (the
 * opponent's reply is unknown). A pawn may also aim diagonally forward: something could be there to take.
 */
export function premoveTargets(fen: string, square: Square): Set<string> {
  const targets = new Set<string>()
  try {
    const chess = new Chess(flipped(fen), { skipValidation: true })
    const piece = chess.get(square)
    if (!piece) return targets
    for (const m of chess.moves({ square, verbose: true })) targets.add(m.to)
    if (piece.type === 'p') {
      const file = square.charCodeAt(0)
      const rank = Number(square[1]) + (piece.color === 'w' ? 1 : -1)
      if (rank >= 1 && rank <= 8) {
        for (const f of [file - 1, file + 1]) {
          if (f >= 97 && f <= 104) targets.add(`${String.fromCharCode(f)}${rank}`)
        }
      }
    }
  } catch {
    // An odd position chess.js won't read: no premove then
  }
  return targets
}

/**
 * The premove as a legal move in the position the opponent left us, or null if it no longer is one.
 * A pawn reaching the last rank becomes a queen.
 */
export function legalPremove(fen: string, from: string, to: string): { uci: string; fenAfter: string } | null {
  try {
    const chess = new Chess(fen)
    const move = chess.moves({ square: from as Square, verbose: true }).find((m) => m.to === to && (!m.promotion || m.promotion === 'q'))
    if (!move) return null
    chess.move({ from: move.from, to: move.to, promotion: move.promotion })
    return { uci: `${move.from}${move.to}${move.promotion ?? ''}`, fenAfter: chess.fen() }
  } catch {
    return null
  }
}
