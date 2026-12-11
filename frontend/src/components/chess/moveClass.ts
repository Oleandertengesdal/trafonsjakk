// The colour of each move class (the review's badges, the graph's dots, the coach's tint).
import type { MoveClass } from '../../chess/classify'

/**
 * One colour per class, the same in light and dark themes, each with at least 3:1 against the white symbol.
 * Warm-to-cold by how good the move is: brick for a blunder, raspberry for a miss, burnt orange and ochre for
 * mistakes and inaccuracies, greens for sound moves, cobalt for an only move, amethyst for brilliance.
 */
export const CLASS_COLOUR: Record<MoveClass, string> = {
  brilliant: '#7a4cc8',
  great: '#3f5fbf',
  best: '#2b7a52',
  excellent: '#4e8a3a',
  good: '#7a8c69',
  book: '#8b5e3c',
  inaccuracy: '#b8820c',
  mistake: '#cc5f18',
  miss: '#c13f78',
  blunder: '#b3261e',
  forced: '#727c86',
}
