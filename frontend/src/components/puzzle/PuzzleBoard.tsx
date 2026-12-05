// A puzzle on the board: you play your moves, the opponent's replies come after a short pause, and the
// result is reported once. Used by the puzzle trainer, the daily puzzle, Puzzle Rush and the training on
// your own mistakes. Give it a `key` per puzzle: a new puzzle starts from scratch.
import { lazy, Suspense, useEffect, useEffectEvent, useMemo, useRef, useState } from 'react'
import { Chess } from 'chess.js'
import { applyReply, puzzleColour, startPuzzle, tryPuzzleMove, type PuzzleState } from '../../chess/puzzle'
import type { Mark } from '../chess/PlayBoard'
import { Skeleton } from '../ui/Skeleton'

const PlayBoard = lazy(() => import('../chess/PlayBoard'))

/** How long the opponent "thinks" before replying, and between moves when showing the solution. */
export const REPLY_MS = 350
export const SOLUTION_STEP_MS = 650

export interface PuzzleBoardProps {
  /** The position the line starts from (Lichess format: before the opponent's first move). */
  fen: string
  /** The line, UCI. */
  moves: readonly string[]
  /** Whether the first move is the opponent's (default true); false when you are to move in `fen`. */
  setup?: boolean
  /** Mark the piece to move. */
  hint?: boolean
  /** Play the rest of the solution on the board (after a miss, or giving up). */
  showSolution?: boolean
  /** Called once when the puzzle is solved or failed. */
  onResult?: (result: 'solved' | 'failed', state: PuzzleState) => void
  /** Called after every change (your move, a reply), e.g. to show whose move it is. */
  onChange?: (state: PuzzleState) => void
  replyMs?: number
}

export function PuzzleBoard({ fen, moves, setup = true, hint = false, showSolution = false, onResult, onChange, replyMs = REPLY_MS }: PuzzleBoardProps) {
  const [state, setState] = useState(() => startPuzzle(fen, moves, { setup }))
  // The side you play, fixed for the puzzle (the board doesn't turn when the opponent replies)
  const [colour] = useState(() => puzzleColour(state))
  const reported = useRef(false)
  // While the solution is being shown: the positions along it and how far we are
  const [step, setStep] = useState(0)
  const line = useMemo(() => {
    const out: { fen: string; lastMove: string }[] = []
    const chess = new Chess(state.fen)
    for (const uci of state.solution) {
      chess.move({ from: uci.slice(0, 2), to: uci.slice(2, 4), promotion: uci[4] ?? 'q' })
      out.push({ fen: chess.fen(), lastMove: uci })
    }
    return out
  }, [state.fen, state.solution])
  const showing = showSolution && state.status !== 'solved' && line.length > 0

  // The opponent's reply, after a pause
  useEffect(() => {
    if (!state.reply) return
    const timer = window.setTimeout(() => setState((s) => applyReply(s)), replyMs)
    return () => window.clearTimeout(timer)
  }, [state.reply, replyMs])

  // Step through the solution
  useEffect(() => {
    if (!showing || step >= line.length) return
    const timer = window.setTimeout(() => setStep((n) => n + 1), step === 0 ? 0 : SOLUTION_STEP_MS)
    return () => window.clearTimeout(timer)
  }, [showing, step, line.length])

  const report = useEffectEvent((s: PuzzleState) => {
    onChange?.(s)
    if (s.status !== 'playing' && !reported.current) {
      reported.current = true
      onResult?.(s.status, s)
    }
  })
  useEffect(() => report(state), [state])

  function onMove(uci: string) {
    const r = tryPuzzleMove(state, uci)
    if (r.result !== 'illegal') setState(r.state)
  }

  const shown = showing && step > 0 ? line[Math.min(step, line.length) - 1] : null
  const marks: Record<string, Mark> = {}
  if (!shown) {
    if (state.status === 'failed' && state.wrongMove) {
      marks[state.wrongMove.slice(0, 2)] = 'wrong'
      marks[state.wrongMove.slice(2, 4)] = 'wrong'
    } else if (state.status === 'solved' && state.lastMove) {
      marks[state.lastMove.slice(2, 4)] = 'right'
    } else if (hint && state.hint && !state.reply) {
      marks[state.hint.slice(0, 2)] = 'hint'
    }
  }

  return (
    <div data-puzzle-status={state.status}>
      <Suspense fallback={<Skeleton className="aspect-square w-full" />}>
        <PlayBoard
          fen={shown?.fen ?? state.fen}
          orientation={colour}
          movable={state.status === 'playing' && !state.reply && !showing ? colour : null}
          lastMove={shown?.lastMove ?? state.lastMove}
          onMove={onMove}
          marks={marks}
        />
      </Suspense>
    </div>
  )
}
