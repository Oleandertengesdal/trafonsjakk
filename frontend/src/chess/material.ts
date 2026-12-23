// What each side has taken, read from the position alone (no moves needed): the pieces missing from the board.
export type Taken = 'P' | 'N' | 'B' | 'R' | 'Q'

const START: Record<Taken, number> = { P: 8, N: 2, B: 2, R: 2, Q: 1 }
const VALUE: Record<Taken, number> = { P: 1, N: 3, B: 3, R: 5, Q: 9 }
/** Least valuable first, as they're usually lined up. */
export const TAKEN_ORDER: readonly Taken[] = ['P', 'N', 'B', 'R', 'Q']

export interface Material {
  /** What White has taken (black pieces), and Black (white pieces). */
  takenBy: { WHITE: Partial<Record<Taken, number>>; BLACK: Partial<Record<Taken, number>> }
  /** White's lead in points, from what stands on the board (so a promoted pawn counts as its queen). */
  lead: number
}

export function material(fen: string): Material {
  const pieces = fen.split(' ')[0]
  const count = (letter: string) => pieces.split(letter).length - 1
  const missing = (white: boolean) => {
    const on = (k: Taken) => count(white ? k : k.toLowerCase())
    // More queens, rooks or minor pieces than at the start were pawns: those pawns weren't taken
    const promoted = TAKEN_ORDER.reduce((n, k) => (k === 'P' ? n : n + Math.max(0, on(k) - START[k])), 0)
    const out: Partial<Record<Taken, number>> = {}
    for (const k of TAKEN_ORDER) {
      const n = START[k] - on(k) - (k === 'P' ? promoted : 0)
      if (n > 0) out[k] = n
    }
    return out
  }
  const points = (white: boolean) => TAKEN_ORDER.reduce((n, k) => n + VALUE[k] * count(white ? k : k.toLowerCase()), 0)
  return { takenBy: { WHITE: missing(false), BLACK: missing(true) }, lead: points(true) - points(false) }
}

/** How a move sounds, from the positions before and after it. */
export function moveSound(before: string, after: string, check: boolean): 'move' | 'capture' | 'check' {
  if (check) return 'check'
  const men = (fen: string) => fen.split(' ')[0].replace(/[^a-z]/gi, '').length
  return men(after) < men(before) ? 'capture' : 'move'
}
