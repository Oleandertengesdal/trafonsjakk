// A puzzle being played: the solver state (chess/puzzle.ts) with its timing. The opponent's first move is
// played on the board after a moment, so you see what they did; their replies come after a short pause;
// the solution plays out a move at a time.
import { useEffect, useState } from 'react'
import { solverReducer, solverView, startPuzzle, startSolver, type SolverAction, type SolverState, type SolverView } from '../../chess/puzzle'
import { useReducedMotion } from '../../lib/motion'

/** How long the opponent "thinks" before replying, and between moves when showing the solution. */
export const REPLY_MS = 400
export const SOLUTION_STEP_MS = 700
/** How long the position is shown before the opponent's first move is played (not with reduced motion). */
export const INTRO_MS = 600

export interface UsePuzzleOptions {
  fen: string
  moves: readonly string[]
  /** Whether the first move is the opponent's (default true); false when you are to move in `fen`. */
  setup?: boolean
  replyMs?: number
  introMs?: number
  stepMs?: number
}

export interface PuzzleHandle {
  state: SolverState
  view: SolverView
  /** Whether the opponent's first move is still to come. */
  intro: boolean
  /** Applies an action now and returns the new state (the same one when nothing happened). */
  act: (action: SolverAction) => SolverState
  /** The board is on the screen (it loads lazily): the opponent's first move can come. */
  onBoardShown: () => void
}

export function usePuzzle({ fen, moves, setup = true, replyMs = REPLY_MS, introMs = INTRO_MS, stepMs = SOLUTION_STEP_MS }: UsePuzzleOptions): PuzzleHandle {
  const [state, setState] = useState(() => startSolver(fen, moves, { setup }))
  const reduced = useReducedMotion()
  const [introOver, setIntroOver] = useState(!setup)
  // With reduced motion the puzzle simply starts after the opponent's move
  const intro = !introOver && !reduced && introMs > 0
  // The pause starts once the board is there, so the first move isn't played before you can see it
  const [shown, setShown] = useState(false)

  useEffect(() => {
    if (!intro || !shown) return
    const timer = window.setTimeout(() => setIntroOver(true), introMs)
    return () => window.clearTimeout(timer)
  }, [intro, shown, introMs])

  // The opponent's reply, after a pause
  const reply = state.board.reply
  useEffect(() => {
    if (!reply) return
    const timer = window.setTimeout(() => setState((s) => solverReducer(s, { type: 'reply' })), replyMs)
    return () => window.clearTimeout(timer)
  }, [reply, state.board.fen, replyMs])

  // The solution, a move at a time
  const step = state.solution?.step ?? -1
  const steps = state.solution?.line.length ?? 0
  useEffect(() => {
    if (state.phase !== 'solution' || step >= steps) return
    const timer = window.setTimeout(() => setState((s) => solverReducer(s, { type: 'solutionStep' })), step === 0 ? stepMs / 2 : stepMs)
    return () => window.clearTimeout(timer)
  }, [state.phase, step, steps, stepMs])

  const view: SolverView = intro ? { fen, lastMove: null, marks: {}, badge: null, movable: false } : solverView(state)

  function act(action: SolverAction): SolverState {
    if (intro) {
      if (action.type === 'move') return state
      // A hint or the solution before the opponent has moved: show their move at once
      setIntroOver(true)
    }
    const next = solverReducer(state, action)
    if (next !== state) setState(next)
    return next
  }

  return { state, view, intro, act, onBoardShown: () => setShown(true) }
}

/** The position you start from (after the opponent's first move), for analysing the puzzle. */
export function puzzleStartFen(fen: string, moves: readonly string[], setup = true): string {
  return startPuzzle(fen, moves, { setup }).fen
}
