// Finding your way around a reviewed game: the key moments (the biggest swings), and the next or previous
// mistake from a move. Pure functions on the review (analysis.ts).
import type { GameReview, MoveReview } from './analysis'
import { ERROR_CLASSES, type MoveClass } from './classify'

/** The classes that make a moment worth going back to. */
const KEY: readonly MoveClass[] = ['brilliant', 'great', 'miss', 'blunder', 'mistake']

/** How much a move changed the game: the winning chance it gave away, or (for a brilliant or only move) what the others would have. */
export function swing(m: MoveReview): number {
  if (m.kind === 'brilliant' || m.kind === 'great') return Math.max(25, m.winSecond !== null ? m.winBefore - m.winSecond : 0)
  return Math.max(0, m.winBefore - m.winAfter)
}

/** The `max` biggest moments of the game, in the order they were played. */
export function keyMoments(review: GameReview, max = 5): MoveReview[] {
  return review.moves
    .filter((m) => m.analysed && m.kind !== null && KEY.includes(m.kind))
    .sort((a, b) => swing(b) - swing(a) || a.ply - b.ply)
    .slice(0, max)
    .sort((a, b) => a.ply - b.ply)
}

/** The ply of the next (`dir` 1) or previous (−1) inaccuracy, mistake, miss or blunder from `ply`; null if none. */
export function nextError(review: GameReview, ply: number, dir: 1 | -1): number | null {
  const moves = dir === 1 ? review.moves.filter((m) => m.ply > ply) : review.moves.filter((m) => m.ply < ply).reverse()
  return moves.find((m) => m.kind !== null && ERROR_CLASSES.includes(m.kind))?.ply ?? null
}
