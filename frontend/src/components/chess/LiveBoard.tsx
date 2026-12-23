// A read-only board showing where a live game stands, with the last move marked. Loaded lazily
// (chess.js and the board aren't needed on most pages).
import { Chess } from 'chess.js'
import { useMemo } from 'react'
import { Chessboard } from 'react-chessboard'
import { kingInCheck, moveSquares, parseMoves, positionAfter } from '../../chess/moves'
import { BOARD_DARK, BOARD_LIGHT, LAST_MOVE, withCheck } from './boardStyle'
import { usePieceMotion } from './pieceMotion'

export default function LiveBoard({ moves, orientation = 'white', id, label }: { moves: string | null; orientation?: 'white' | 'black'; id: string; /** What it shows, for screen readers. */ label: string }) {
  const sans = useMemo(() => {
    const parsed = parseMoves(moves ?? '')
    return parsed.sans
  }, [moves])
  const last = sans.length > 0 ? moveSquares(sans)[sans.length - 1] : null
  const fen = useMemo(() => positionAfter(sans, sans.length), [sans])
  const king = useMemo(() => kingInCheck(new Chess(fen)), [fen])
  const motion = usePieceMotion(fen, orientation)
  return (
    <div role="img" aria-label={label}>
      <Chessboard
        options={{
          id,
          position: fen,
          boardOrientation: orientation,
          allowDragging: false,
          allowDrawingArrows: false,
          ...motion.options,
          lightSquareStyle: BOARD_LIGHT,
          darkSquareStyle: BOARD_DARK,
          squareStyles: withCheck(last ? { [last.from]: LAST_MOVE, [last.to]: LAST_MOVE } : {}, king),
        }}
      />
    </div>
  )
}
