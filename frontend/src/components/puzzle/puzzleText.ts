// Small helpers for showing puzzles: theme names, times, and which side you play.
import type { Colour, Puzzle, RushMode } from '../../api/types'
import type { Dict } from '../../i18n/en'

/**
 * A Lichess theme id in words: translated when we know it, otherwise the id made readable
 * ("queenRookEndgame" → "Queen rook endgame"), so a new theme never shows as code.
 */
export function themeName(t: Dict, id: string): string {
  const known = t.puzzles.themeNames[id]
  if (known) return known
  const words = id
    .replace(/([a-z])([A-Z0-9])/g, '$1 $2')
    .replace(/[_-]+/g, ' ')
    .trim()
    .toLowerCase()
  return words.charAt(0).toUpperCase() + words.slice(1)
}

/** 75 → "1:15", 9 → "0:09". */
export function formatSeconds(seconds: number): string {
  const s = Math.max(0, Math.round(seconds))
  return `${Math.floor(s / 60)}:${String(s % 60).padStart(2, '0')}`
}

/** The side you play: the other one than the side to move in `fen` (the opponent moves first). */
export function puzzleSide(puzzle: Pick<Puzzle, 'fen'>, setup = true): Colour {
  const toMove = puzzle.fen.split(' ')[1] === 'b' ? 'BLACK' : 'WHITE'
  if (!setup) return toMove
  return toMove === 'WHITE' ? 'BLACK' : 'WHITE'
}

/** The position on Lichess's analysis board, from your side. */
export function lichessAnalysisUrl(fen: string, side: Colour): string {
  return `https://lichess.org/analysis/${fen.replace(/ /g, '_')}?color=${side === 'WHITE' ? 'white' : 'black'}`
}

export const RUSH_MODES: readonly RushMode[] = ['THREE_MINUTES', 'FIVE_MINUTES', 'SURVIVAL']
