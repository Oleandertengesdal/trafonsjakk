// The board for going through a game, live or finished: the evaluation bar beside it when analysing, the
// last move marked, the engine's move as an arrow. The board itself only redraws when what it shows
// changes, not every time the engine has a new thought; pieces slide to their squares (pieceMotion).
import { Chess, type Square } from 'chess.js'
import { memo, useMemo, useState } from 'react'
import { Chessboard } from 'react-chessboard'
import { scoreText, winPercent, type Score } from '../../chess/analysis'
import type { MoveClass } from '../../chess/classify'
import { kingInCheck } from '../../chess/moves'
import { useI18n } from '../../i18n/I18nProvider'
import { BoardGrid } from './BoardGrid'
import { BOARD_DARK, BOARD_LIGHT, LAST_MOVE, PICKED, withCheck } from './boardStyle'
import { EvalBar } from './EvalGraph'
import { MoveBadge } from './MoveBadge'
import { usePieceMotion } from './pieceMotion'
import { TargetMark } from './TargetMark'

const ARROW = 'rgb(43 106 75 / 0.85)'

export interface AnalysisBoardProps {
  id: string
  fen: string
  orientation: 'white' | 'black'
  /** The move that led here, as UCI ("e2e4"). */
  lastMove: string | null
  /** The engine's move in this position, as UCI, drawn as an arrow. */
  best: string | null
  /**
   * The evaluation for the bar; null for none (no bar, or an empty place for it with `bar`); 'pending' while
   * the engine starts over on a new position: the bar keeps the last evaluation until the new one comes.
   */
  score: Score | 'pending' | null
  /** Analysis is on: the bar keeps its place beside the board, so the board never changes width. */
  bar?: boolean
  /** Pieces can be moved (trying your own moves). */
  interactive?: boolean
  selected?: string | null
  onMove?: (from: string, to: string) => boolean
  /** A square was tapped, for a page that keeps `selected` itself. Without it the board does: a piece, then where to. */
  onSquare?: (square: string) => void
  /** The review's mark for the move that led here, on the square it went to. `id` changes per move, to animate it in. */
  badge?: { square: string; kind: MoveClass; label: string; id: number } | null
}

/** A square's place on the board, for something drawn on top of it. */
function squarePlace(square: string, orientation: 'white' | 'black') {
  const file = square.charCodeAt(0) - 97
  const rank = Number(square[1]) - 1
  return { left: `${(orientation === 'white' ? file : 7 - file) * 12.5}%`, top: `${(orientation === 'white' ? 7 - rank : rank) * 12.5}%` }
}

const scoreKey = (score: Score) => ('mate' in score ? `${score.by}#${score.mate}` : `${score.cp}`)

export function AnalysisBoard({ score, bar, badge, ...board }: AnalysisBoardProps) {
  const { t, f } = useI18n()
  // The last evaluation, for the bar while the next one is on its way (only then: a position the engine
  // may not look at gets none, not the one before it)
  const [held, setHeld] = useState<Score | null>(null)
  const known = score === 'pending' ? null : score
  if (known && (!held || scoreKey(known) !== scoreKey(held))) setHeld(known)
  else if (score === null && held) setHeld(null)
  const shown = known ?? (score === 'pending' ? held : null)
  return (
    <div className="flex gap-2">
      {shown ? (
        <EvalBar white={winPercent(shown)} whiteAtBottom={board.orientation === 'white'} label={t.analysis.evalBar(scoreText(shown, f.decimal1))} />
      ) : (
        (bar || score === 'pending') && <div aria-hidden data-testid="eval-bar-place" className="w-3 shrink-0" />
      )}
      <div className="relative min-w-0 flex-1">
        <div className="overflow-hidden rounded-control border border-line">
          <Board {...board} />
        </div>
        {badge && <SquareBadge {...badge} orientation={board.orientation} />}
      </div>
    </div>
  )
}

/**
 * The badge in the top-right corner of a square, over the board (which itself is 1 px inside the border). It
 * stays inside the board on edge squares, so nothing is clipped or sticks out on a phone.
 */
function SquareBadge({ square, kind, label, id, orientation }: NonNullable<AnalysisBoardProps['badge']> & { orientation: 'white' | 'black' }) {
  const file = square.charCodeAt(0) - 97
  const rank = Number(square[1]) - 1
  const col = orientation === 'white' ? file : 7 - file
  const row = orientation === 'white' ? 7 - rank : rank
  return (
    <span
      key={id}
      data-testid="board-badge"
      className="pointer-events-none absolute inset-px"
    >
      <MoveBadge
        kind={kind}
        label={label}
        ring
        className="absolute size-[5.2%] min-h-4 min-w-4 animate-badge drop-shadow-[0_1px_2px_rgb(0_0_0/0.35)]"
        style={{ left: `calc(${(col + 1) * 12.5}% - 5.2% - 0.4%)`, top: `calc(${row * 12.5}% + 0.4%)` }}
      />
    </span>
  )
}

const Board = memo(function Board({ id, fen, orientation, lastMove, best, interactive = false, selected: chosen = null, onMove, onSquare }: Omit<AnalysisBoardProps, 'score'>) {
  const [own, setOwn] = useState<{ fen: string; square: string } | null>(null)
  const selected = onSquare ? chosen : own?.fen === fen ? own.square : null
  const chess = useMemo(() => {
    try {
      return new Chess(fen === 'start' ? undefined : fen)
    } catch {
      return null // An odd position: shown without marks
    }
  }, [fen])
  const targets = useMemo(
    () => new Set<string>(interactive && selected ? chess?.moves({ square: selected as Square, verbose: true }).map((m) => m.to) : []),
    [chess, interactive, selected],
  )
  function choose(square: string) {
    if (!interactive) return
    if (onSquare) return onSquare(square)
    if (selected && selected !== square && onMove?.(selected, square)) return setOwn(null)
    setOwn(square !== selected && chess?.get(square as Square)?.color === chess?.turn() ? { fen, square } : null)
  }
  const arrows = useMemo(() => (best ? [{ startSquare: best.slice(0, 2), endSquare: best.slice(2, 4), color: ARROW }] : []), [best])
  const squareStyles = useMemo(
    () =>
      withCheck(
        {
          ...(lastMove ? { [lastMove.slice(0, 2)]: LAST_MOVE, [lastMove.slice(2, 4)]: LAST_MOVE } : {}),
          ...(selected ? { [selected]: PICKED } : {}),
        },
        chess && kingInCheck(chess),
      ),
    [lastMove, selected, chess],
  )
  const motion = usePieceMotion(fen, orientation)
  return (
    <div className="relative">
      <div aria-hidden>
        <Chessboard
          options={{
            id,
            position: fen,
            boardOrientation: orientation,
            allowDragging: interactive,
            allowDrawingArrows: false,
            onPieceDrop: ({ sourceSquare, targetSquare }) => {
              if (!interactive || !targetSquare || !onMove?.(sourceSquare, targetSquare)) return false
              motion.dropped(sourceSquare, targetSquare)
              return true
            },
            onSquareClick: ({ square }) => choose(square),
            arrows,
            ...motion.options,
            lightSquareStyle: BOARD_LIGHT,
            darkSquareStyle: BOARD_DARK,
            squareStyles,
          }}
        />
      </div>
      {[...targets].map((square) => (
        <span key={square} aria-hidden className="pointer-events-none absolute size-[12.5%]" style={squarePlace(square, orientation)}>
          <TargetMark taken={chess?.get(square as Square) !== undefined} />
        </span>
      ))}
      <BoardGrid
        fen={fen}
        orientation={orientation}
        lastMove={lastMove}
        interactive={interactive}
        selected={selected}
        targets={targets}
        onSquare={choose}
        onEscape={selected ? () => choose(selected) : null}
      />
    </div>
  )
})
