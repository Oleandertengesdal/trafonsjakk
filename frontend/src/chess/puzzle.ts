// Playing a puzzle: a position and the line that solves it, in the Lichess puzzle format (UCI moves; by
// default the first move is the opponent's, played before you take over). You find your moves, the
// opponent's replies are played for you. Any move that mates counts as right (and ends it), as on Lichess.
//
// Two layers, both pure (the board and the timing live in the components):
// - PuzzleState: the position along the line. A wrong move stops it ('failed'), keeping the position
//   before that move; `retryPuzzle` takes the wrong move back.
// - SolverState: a puzzle as the trainer plays it, with retries from the mistake (never from the start),
//   hints, the solution played out, and the verdict that counts for the rating: decided once, by the
//   first mistake, hint or look at the solution, or by solving it cleanly.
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

/** After a wrong move: takes back only that move, so you try again from the same position. */
export function retryPuzzle(state: PuzzleState): PuzzleState {
  if (state.status !== 'failed') return state
  return at(state.fen, state.moves, state.next, { lastMove: state.lastMove })
}

/** Plays the opponent's waiting reply; your turn again. */
export function applyReply(state: PuzzleState): PuzzleState {
  if (!state.reply) return state
  const after = play(state.fen, state.reply)
  if (!after) throw new Error(`Puzzle reply ${state.reply} is not legal`)
  return at(after.fen(), state.moves, state.next + 1, { lastMove: state.reply })
}

// ---- The solver ------------------------------------------------------------------------------------------

/**
 * Where a puzzle stands: finding moves; just made a mistake (the wrong move is on the board, Try again
 * takes it back); solved; or the solution being played out (and then shown).
 */
export type SolverPhase = 'playing' | 'mistake' | 'solved' | 'solution'

/** What counts for the rating: decided once, by the first mistake, hint or solution, or a clean solve. */
export type Verdict = 'solved' | 'missed'

export interface SolverState {
  board: PuzzleState
  phase: SolverPhase
  /** The side you play. */
  colour: Colour
  verdict: Verdict | null
  /** Wrong moves so far. */
  mistakes: number
  /** Right moves of yours so far. */
  found: number
  /** The hint for the move to find now: 1 the piece, 2 the piece and its square. */
  hintLevel: 0 | 1 | 2
  /** The positions along the rest of the line from where you asked for it, and how many are on the board. */
  solution: { line: readonly { fen: string; lastMove: string }[]; step: number } | null
}

export type SolverAction =
  | { type: 'move'; uci: string }
  | { type: 'reply' }
  | { type: 'retry' }
  | { type: 'hint' }
  | { type: 'showSolution' }
  | { type: 'solutionStep' }

/** A puzzle ready to solve (see {@link startPuzzle} for `setup`). */
export function startSolver(fen: string, moves: readonly string[], { setup = true } = {}): SolverState {
  const board = startPuzzle(fen, moves, { setup })
  return { board, phase: 'playing', colour: puzzleColour(board), verdict: null, mistakes: 0, found: 0, hintLevel: 0, solution: null }
}

function lineFrom(fen: string, moves: readonly string[]) {
  const out: { fen: string; lastMove: string }[] = []
  let pos = fen
  for (const uci of moves) {
    const after = play(pos, uci)
    if (!after) break
    pos = after.fen()
    out.push({ fen: pos, lastMove: uci })
  }
  return out
}

/** The next state; the same object when the action does nothing now. */
export function solverReducer(state: SolverState, action: SolverAction): SolverState {
  switch (action.type) {
    case 'move': {
      if (state.phase !== 'playing') return state
      const { state: board, result } = tryPuzzleMove(state.board, action.uci)
      if (result === 'illegal') return state
      if (result === 'wrong') return { ...state, board, phase: 'mistake', mistakes: state.mistakes + 1, verdict: state.verdict ?? 'missed' }
      if (result === 'solved') return { ...state, board, phase: 'solved', found: state.found + 1, hintLevel: 0, verdict: state.verdict ?? 'solved' }
      return { ...state, board, found: state.found + 1, hintLevel: 0 }
    }
    case 'reply':
      return state.board.reply ? { ...state, board: applyReply(state.board) } : state
    case 'retry':
      return state.phase === 'mistake' ? { ...state, phase: 'playing', board: retryPuzzle(state.board) } : state
    case 'hint':
      if (state.phase !== 'playing' || state.board.reply || state.hintLevel >= 2) return state
      return { ...state, hintLevel: (state.hintLevel + 1) as 1 | 2, verdict: state.verdict ?? 'missed' }
    case 'showSolution': {
      if (state.phase !== 'playing' && state.phase !== 'mistake') return state
      // From where you are: a wrong move is taken back, a waiting reply is played first
      let board = state.phase === 'mistake' ? retryPuzzle(state.board) : state.board
      if (board.reply) board = applyReply(board)
      const line = lineFrom(board.fen, board.moves.slice(board.next))
      return { ...state, board, phase: 'solution', hintLevel: 0, verdict: state.verdict ?? 'missed', solution: { line, step: 0 } }
    }
    case 'solutionStep': {
      const sol = state.solution
      if (state.phase !== 'solution' || !sol || sol.step >= sol.line.length) return state
      return { ...state, solution: { ...sol, step: sol.step + 1 } }
    }
  }
}

/** Whether the solution has been played out to its end. */
export function solutionDone(state: SolverState): boolean {
  return state.phase === 'solution' && !!state.solution && state.solution.step >= state.solution.line.length
}

export type SquareMark = 'hint' | 'right' | 'wrong'

/** What the board shows: the position, the move to highlight, marked squares and a ✓ or ✗ on one. */
export interface SolverView {
  fen: string
  lastMove: string | null
  marks: Record<string, SquareMark>
  badge: { square: string; kind: 'right' | 'wrong' } | null
  /** Whether you may move now. */
  movable: boolean
}

export function solverView(state: SolverState): SolverView {
  const { board } = state
  const marks: Record<string, SquareMark> = {}
  if (state.phase === 'mistake' && board.wrongMove) {
    // The wrong move is shown played, marked; Try again takes it back
    const after = play(board.fen, board.wrongMove)
    const [from, to] = [board.wrongMove.slice(0, 2), board.wrongMove.slice(2, 4)]
    marks[from] = 'wrong'
    marks[to] = 'wrong'
    return { fen: after?.fen() ?? board.fen, lastMove: board.wrongMove, marks, badge: { square: to, kind: 'wrong' }, movable: false }
  }
  if (state.phase === 'solution' && state.solution) {
    const { line, step } = state.solution
    const shown = step > 0 ? line[step - 1] : null
    if (shown && step === line.length) marks[shown.lastMove.slice(2, 4)] = 'right'
    return { fen: shown?.fen ?? board.fen, lastMove: shown?.lastMove ?? board.lastMove, marks, badge: null, movable: false }
  }
  // Your right move: ✓ on its square until the reply comes (and for good on the last one)
  const right = state.phase === 'solved' || (state.phase === 'playing' && board.reply !== null)
  if (right && board.lastMove) {
    const to = board.lastMove.slice(2, 4)
    marks[to] = 'right'
    return { fen: board.fen, lastMove: board.lastMove, marks, badge: { square: to, kind: 'right' }, movable: false }
  }
  if (state.phase === 'playing' && board.hint) {
    if (state.hintLevel >= 1) marks[board.hint.slice(0, 2)] = 'hint'
    if (state.hintLevel >= 2) marks[board.hint.slice(2, 4)] = 'hint'
  }
  return { fen: board.fen, lastMove: board.lastMove, marks, badge: null, movable: state.phase === 'playing' && !board.reply }
}
