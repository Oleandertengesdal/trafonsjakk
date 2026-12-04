// Playing a puzzle: a position and the line that solves it, in the Lichess puzzle format (UCI moves; by
// default the first move is the opponent's, played before you take over). You find your moves, the
// opponent's replies are played for you. A wrong move fails the puzzle; any move that mates counts as
// right (and ends it), as on Lichess. Pure functions: the board and the timing live in the components.
import { Chess } from 'chess.js'
import type { Colour } from '../api/types'

export interface PuzzleState {
  /** The position now. */
  fen: string
  /** The whole line, UCI. */
  moves: readonly string[]
  /** Index in `moves` of the next move you should find. */
  next: number
  status: 'playing' | 'solved' | 'failed'
  /** The last move played (to highlight), UCI. */
  lastMove: string | null
  /** The opponent's reply to play next (after a short pause), or null. */
  reply: string | null
  /** The move that failed the puzzle. */
  wrongMove: string | null
  /** The move to find now (for a hint), null when it's over. */
  hint: string | null
  /** The rest of the line from here, your moves and the replies (also after a wrong move). */
  solution: string[]
}

export type MoveResult = 'correct' | 'solved' | 'wrong' | 'illegal'

function play(fen: string, uci: string): Chess | null {
  const chess = new Chess(fen)
  try {
    chess.move({ from: uci.slice(0, 2), to: uci.slice(2, 4), promotion: uci[4] ?? 'q' })
    return chess
  } catch {
    return null
  }
}

function at(fen: string, moves: readonly string[], next: number, extra: Partial<PuzzleState> = {}): PuzzleState {
  const over = extra.status !== undefined && extra.status !== 'playing'
  return {
    fen,
    moves,
    next,
    status: 'playing',
    lastMove: null,
    reply: null,
    wrongMove: null,
    hint: over ? null : (moves[next] ?? null),
    solution: over ? [] : moves.slice(next),
    ...extra,
  }
}

/**
 * The puzzle ready to play. With `setup` (the default, Lichess's format) the first move is the
 * opponent's and is played straight away; without it you are to move in `fen` (your own mistakes).
 */
export function startPuzzle(fen: string, moves: readonly string[], { setup = true } = {}): PuzzleState {
  if (!setup) return at(fen, moves, 0)
  const after = play(fen, moves[0])
  if (!after) throw new Error(`Puzzle setup move ${moves[0]} is not legal`)
  return at(after.fen(), moves, 1, { lastMove: moves[0] })
}

/** The colour you play: the side to move when it's your turn. */
export function puzzleColour(state: PuzzleState): Colour {
  const turn = state.fen.split(' ')[1]
  // While a reply is pending it's the opponent's turn in `fen`
  const mine = state.reply ? (turn === 'w' ? 'b' : 'w') : turn
  return mine === 'w' ? 'WHITE' : 'BLACK'
}

const sameMove = (a: string, b: string) => a.slice(0, 4) === b.slice(0, 4) && (a[4] ?? 'q') === (b[4] ?? 'q')

/** Your move. A right move gives the state with the opponent's reply waiting (see {@link applyReply}). */
export function tryPuzzleMove(state: PuzzleState, uci: string): { state: PuzzleState; result: MoveResult } {
  if (state.status !== 'playing' || state.reply) return { state, result: 'illegal' }
  const after = play(state.fen, uci)
  if (!after) return { state, result: 'illegal' }
  const expected = state.moves[state.next]
  const lastOfLine = state.next >= state.moves.length - 1
  // A mate is always right, even if the line goes another way (several moves can mate)
  const right = sameMove(uci, expected) || after.isCheckmate()
  if (!right) {
    // The position stays as it was, so the solution can still be shown from here
    return { state: { ...state, status: 'failed', wrongMove: uci, hint: null }, result: 'wrong' }
  }
  const played = uci.length === 4 && sameMove(uci, expected) ? expected : uci
  if (lastOfLine || after.isCheckmate()) {
    return { state: at(after.fen(), state.moves, state.moves.length, { status: 'solved', lastMove: played }), result: 'solved' }
  }
  const reply = state.moves[state.next + 1]
  return {
    state: { ...at(after.fen(), state.moves, state.next + 1, { lastMove: played, reply }), hint: null, solution: state.moves.slice(state.next + 1) },
    result: 'correct',
  }
}

/** Plays the opponent's waiting reply; your turn again. */
export function applyReply(state: PuzzleState): PuzzleState {
  if (!state.reply) return state
  const after = play(state.fen, state.reply)
  if (!after) throw new Error(`Puzzle reply ${state.reply} is not legal`)
  return at(after.fen(), state.moves, state.next + 1, { lastMove: state.reply })
}
