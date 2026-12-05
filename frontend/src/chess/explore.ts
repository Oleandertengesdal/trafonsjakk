// Exploring a position in a daily game, as on chess.com: from the game's position, try moves for both
// sides, step back and forth, branch off. A sandbox: nothing is sent, and there's no engine (fair play).
// The line is kept in the browser per game, for as long as the game is still in that position.
import { Chess } from 'chess.js'

export interface Exploration {
  /** The game position it starts from. */
  start: string
  /** The line tried, UCI. */
  moves: string[]
  /** How many of them are played on the board (0 = the game position). */
  at: number
}

export interface ExploreMove {
  /** Its position in the line, 1-based (goTo(e, index) shows the board after it). */
  index: number
  /** "12." for White, "12…" for Black. */
  label: string
  san: string
  /** The move the board shows now. */
  current: boolean
}

export const startExploration = (start: string): Exploration => ({ start, moves: [], at: 0 })

function apply(chess: Chess, uci: string) {
  chess.move({ from: uci.slice(0, 2), to: uci.slice(2, 4), promotion: uci[4] })
}

/** The line replayed, or null if a move in it isn't legal. */
function replay(start: string, moves: readonly string[]): Chess | null {
  try {
    const chess = new Chess(start)
    for (const uci of moves) apply(chess, uci)
    return chess
  } catch {
    return null
  }
}

export function explorePosition(e: Exploration): { fen: string; lastMove: string | null } {
  const chess = replay(e.start, e.moves.slice(0, e.at))
  return { fen: chess?.fen() ?? e.start, lastMove: e.at > 0 ? e.moves[e.at - 1] : null }
}

/**
 * A move on the board. The line's next move just steps forward (the rest is kept); another move branches
 * off there. Null if it isn't legal.
 */
export function playInExploration(e: Exploration, uci: string): Exploration | null {
  if (e.moves[e.at] === uci) return { ...e, at: e.at + 1 }
  const chess = replay(e.start, e.moves.slice(0, e.at))
  if (!chess) return null
  try {
    apply(chess, uci)
  } catch {
    return null
  }
  return { ...e, moves: [...e.moves.slice(0, e.at), uci], at: e.at + 1 }
}

/** Shows the board after the n-th move of the line (0 = the game position), within bounds. */
export const goTo = (e: Exploration, n: number): Exploration => ({ ...e, at: Math.max(0, Math.min(e.moves.length, n)) })

/** The line in notation, numbered on from the game; `gamePly` = moves already played in the game. */
export function exploreMoves(e: Exploration, gamePly: number): ExploreMove[] {
  const chess = new Chess(e.start)
  return e.moves.map((uci, i) => {
    const ply = gamePly + i
    const san = chess.move({ from: uci.slice(0, 2), to: uci.slice(2, 4), promotion: uci[4] }).san
    const number = Math.floor(ply / 2) + 1
    return { index: i + 1, label: ply % 2 === 0 ? `${number}.` : `${number}…`, san, current: i + 1 === e.at }
  })
}

const key = (gameId: number) => `tf-explore-${gameId}`

/** The saved line for this game, if the game is still in the position it starts from. */
export function loadExploration(gameId: number, fen: string): Exploration {
  try {
    const raw = localStorage.getItem(key(gameId))
    const saved = raw ? (JSON.parse(raw) as Partial<Exploration>) : null
    if (
      saved?.start === fen &&
      Array.isArray(saved.moves) &&
      saved.moves.every((m) => typeof m === 'string') &&
      typeof saved.at === 'number' &&
      replay(fen, saved.moves)
    ) {
      return { start: fen, moves: saved.moves, at: Math.max(0, Math.min(saved.moves.length, saved.at)) }
    }
  } catch {
    // Unreadable or no storage (private mode): start afresh
  }
  return startExploration(fen)
}

export function saveExploration(gameId: number, e: Exploration) {
  try {
    if (e.moves.length === 0) localStorage.removeItem(key(gameId))
    else localStorage.setItem(key(gameId), JSON.stringify(e))
  } catch {
    // No storage: the line just isn't kept
  }
}
