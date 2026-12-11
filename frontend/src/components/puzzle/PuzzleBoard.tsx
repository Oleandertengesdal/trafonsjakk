// A puzzle on the board. `PuzzleBoardView` draws what the solver says (the position, marked squares, a ✓ on
// a right move and a ✗ on a wrong one); `PuzzleBoard` plays a puzzle on its own, for Puzzle Rush, where a
// wrong move ends the puzzle. Give either a `key` per puzzle: a new puzzle starts from scratch.
import { lazy, Suspense, useEffect, useEffectEvent, useRef } from 'react'
import { Check, X } from 'lucide-react'
import type { Colour } from '../../api/types'
import type { SolverPhase, SolverView } from '../../chess/puzzle'
import { cn } from '../../lib/cn'
import { Skeleton } from '../ui/Skeleton'
import { usePuzzle } from './usePuzzle'

const PlayBoard = lazy(() => import('../chess/PlayBoard'))

/** Where a square is on the board, in eighths from the top left. */
function squareAt(square: string, orientation: Colour) {
  const file = square.charCodeAt(0) - 97
  const rank = Number(square[1]) - 1
  return orientation === 'WHITE' ? { col: file, row: 7 - rank } : { col: 7 - file, row: rank }
}

/** A ✓ or ✗ in the top right corner of a square: how the move to it went. */
function MoveBadge({ square, kind, orientation }: { square: string; kind: 'right' | 'wrong'; orientation: Colour }) {
  const { col, row } = squareAt(square, orientation)
  const Icon = kind === 'right' ? Check : X
  return (
    <span
      aria-hidden
      data-badge={kind}
      className="pointer-events-none absolute z-10 grid w-[5.5%] min-w-4 -translate-x-[78%] -translate-y-[22%] place-items-center"
      style={{ left: `${(col + 1) * 12.5}%`, top: `${row * 12.5}%` }}
    >
      <span
        className={cn(
          'grid aspect-square w-full motion-safe:animate-pop place-items-center rounded-full text-white shadow-[0_1px_3px_rgb(0_0_0/0.35)] ring-2 ring-white/90',
          kind === 'right' ? 'bg-[#2f8a57]' : 'bg-[#c2412f]',
        )}
      >
        <Icon className="size-[70%]" strokeWidth={3.25} />
      </span>
    </span>
  )
}

/** Says when it's on the screen: inside the Suspense, that's when the lazy board has loaded. */
function Shown({ onShown }: { onShown?: () => void }) {
  const shown = useEffectEvent(() => onShown?.())
  useEffect(() => shown(), [])
  return null
}

export interface PuzzleBoardViewProps {
  view: SolverView
  orientation: Colour
  phase: SolverPhase
  onMove: (uci: string) => void
  /** Called once the board is on the screen. */
  onShown?: () => void
}

export function PuzzleBoardView({ view, orientation, phase, onMove, onShown }: PuzzleBoardViewProps) {
  return (
    <div data-puzzle-status={phase} className="relative">
      <Suspense fallback={<Skeleton className="aspect-square w-full" />}>
        <PlayBoard
          fen={view.fen}
          orientation={orientation}
          movable={view.movable ? orientation : null}
          lastMove={view.lastMove}
          onMove={onMove}
          marks={view.marks}
        />
        <Shown onShown={onShown} />
        {/* Inside the board's 1 px border */}
        <div className="pointer-events-none absolute inset-px">
          {view.badge && <MoveBadge key={`${view.badge.square}-${view.badge.kind}`} {...view.badge} orientation={orientation} />}
        </div>
      </Suspense>
    </div>
  )
}

export interface PuzzleBoardProps {
  /** The position the line starts from (Lichess format: before the opponent's first move). */
  fen: string
  /** The line, UCI. */
  moves: readonly string[]
  /** Whether the first move is the opponent's (default true); false when you are to move in `fen`. */
  setup?: boolean
  /** Called once: solved, or failed on the first wrong move (no retries here). */
  onResult?: (result: 'solved' | 'failed') => void
  replyMs?: number
  introMs?: number
}

/** A puzzle that ends at the first wrong move (Puzzle Rush). */
export function PuzzleBoard({ fen, moves, setup = true, onResult, replyMs, introMs }: PuzzleBoardProps) {
  const puzzle = usePuzzle({ fen, moves, setup, replyMs, introMs })
  const reported = useRef(false)
  function onMove(uci: string) {
    const next = puzzle.act({ type: 'move', uci })
    if (reported.current || (next.phase !== 'solved' && next.phase !== 'mistake')) return
    reported.current = true
    onResult?.(next.phase === 'solved' ? 'solved' : 'failed')
  }
  return (
    <PuzzleBoardView view={puzzle.view} orientation={puzzle.state.colour} phase={puzzle.state.phase} onMove={onMove} onShown={puzzle.onBoardShown} />
  )
}
