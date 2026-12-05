// Judging your move in an exercise: the engine's move is right; another move is "good too" when the engine
// finds your winning chance after it close to what the engine's move keeps; anything else is wrong.
import { Chess } from 'chess.js'
import type { Colour, Mistake } from '../../api/types'
import { winPercent, type Score } from '../../chess/analysis'

/**
 * How many percentage points of winning chance another move may give away compared with the engine's move
 * and still count as solved. Below the 10 points lichess calls an inaccuracy, and wide enough to absorb the
 * noise of a short search (the check is depth 14 / at most 1.5 s, the same as the game review).
 */
export const GOOD_ENOUGH = 6

export type Verdict =
  | { kind: 'right' }
  /** Not the engine's move, but nearly as good: solved. */
  | { kind: 'good'; win: number }
  /** `win` is null when there's no engine to ask. */
  | { kind: 'wrong'; win: number | null }

/** Your winning chance (0–100) from an engine score, which is from White's side. */
export function winFor(colour: Colour, score: Score): number {
  const white = winPercent(score)
  return colour === 'WHITE' ? white : 100 - white
}

/** Your winning chance in a finished position, without asking the engine: mate is 100, a draw 50. */
export function finishedWin(fen: string): number | null {
  const chess = new Chess(fen)
  if (chess.isCheckmate()) return 100 // you just moved, so the mate is yours
  if (chess.isDraw() || chess.isStalemate()) return 50
  return null
}

/** The verdict on `uci`, given your winning chance after it (null: the engine couldn't say). */
export function verdict(mistake: Pick<Mistake, 'best' | 'winBefore'>, uci: string, win: number | null): Verdict {
  if (uci === mistake.best.uci) return { kind: 'right' }
  if (win === null) return { kind: 'wrong', win: null }
  return win >= mistake.winBefore - GOOD_ENOUGH ? { kind: 'good', win } : { kind: 'wrong', win }
}

/** The full move number of a ply: plies 1 and 2 are move 1. */
export const moveNumber = (ply: number) => Math.floor((ply - 1) / 2) + 1

/** "23. Bxf7" for White's move, "23... Bxf7" for Black's. */
export const numberedMove = (ply: number, san: string) => `${moveNumber(ply)}${ply % 2 === 1 ? '.' : '...'} ${san}`

/** A typed move, "Nf3" or "g1f3" / "e7e8q" → the move in `fen` as UCI and the position after it, or null if it isn't legal. */
export function parseTypedMove(fen: string, text: string): { uci: string; fen: string } | null {
  const raw = text.trim()
  if (!raw) return null
  const chess = new Chess(fen)
  const uci = /^([a-h][1-8])([a-h][1-8])([qrbn])?$/i.exec(raw)
  try {
    const move = uci
      ? chess.move({ from: uci[1].toLowerCase(), to: uci[2].toLowerCase(), promotion: uci[3]?.toLowerCase() ?? 'q' })
      : chess.move(raw.replace(/0-0-0/g, 'O-O-O').replace(/0-0/g, 'O-O'), { strict: false })
    return { uci: `${move.from}${move.to}${move.promotion ?? ''}`, fen: chess.fen() }
  } catch {
    return null
  }
}
