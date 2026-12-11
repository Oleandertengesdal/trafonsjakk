import { act, render, screen } from '@testing-library/react'
import { Chess } from 'chess.js'
import { useState } from 'react'
import type { ChessboardOptions } from 'react-chessboard'
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'
import type { Score } from '../../chess/analysis'
import { en } from '../../i18n/en'
import { I18nProvider } from '../../i18n/I18nProvider'
import { DURATION } from '../../lib/motion'
import { AnalysisBoard, type AnalysisBoardProps } from './AnalysisBoard'
import { PieceMotion } from './pieceMotion'

// Every render of the board, with the options it was given (the real board still draws)
const boards = vi.hoisted(() => ({ options: [] as ChessboardOptions[] }))
vi.mock('react-chessboard', async (importOriginal) => {
  const real = await importOriginal<typeof import('react-chessboard')>()
  return {
    ...real,
    Chessboard: (props: { options?: ChessboardOptions }) => {
      boards.options.push(props.options!)
      return <real.Chessboard {...props} />
    },
  }
})

const START = new Chess().fen()
const after = (...moves: string[]) => {
  const chess = new Chess()
  for (const m of moves) chess.move(m)
  return chess.fen()
}

/** Motion is fine (or not), and the pieces' animations are recorded. */
function stubMotion(allowed: boolean) {
  vi.stubGlobal('matchMedia', (query: string) => ({
    matches: query.includes('no-preference') ? allowed : !allowed,
    media: query,
    addEventListener: () => {},
    removeEventListener: () => {},
  }))
  const animate = vi.fn<(this: HTMLElement, frames: Keyframe[], options: KeyframeAnimationOptions) => Animation>(
    () => ({ cancel: vi.fn() }) as unknown as Animation,
  )
  Element.prototype.animate = animate as unknown as Element['animate']
  Element.prototype.getAnimations = () => []
  return animate
}

/** Which piece slid, and from where. */
const slides = (animate: ReturnType<typeof stubMotion>) =>
  animate.mock.contexts.map((el, i) => {
    const frames = animate.mock.calls[i][0]
    const square = (el as HTMLElement).closest('[data-square]')?.getAttribute('data-square')
    return `${(el as HTMLElement).dataset.movingPiece}@${square} from ${frames[0].transform}`
  })

const board = (props: Partial<AnalysisBoardProps> = {}) => (
  <I18nProvider>
    <AnalysisBoard id="test" fen={START} orientation="white" lastMove={null} best={null} score={null} {...props} />
  </I18nProvider>
)

beforeEach(() => {
  localStorage.setItem('tf-lang', 'en')
  boards.options = []
})
afterEach(() => vi.unstubAllGlobals())

describe('pieces moving on the board', () => {
  it('slide to their new square once, from where they were, over --dur-base', () => {
    const animate = stubMotion(true)
    const { rerender } = render(board())
    expect(animate).not.toHaveBeenCalled()

    rerender(board({ fen: after('e4'), lastMove: 'e2e4' }))
    expect(slides(animate)).toEqual(['wP@e4 from translate(0%, 200%)'])
    expect(animate.mock.calls[0][1]).toMatchObject({ duration: DURATION.base })

    // Drawn again for something else (the engine's arrow): nothing moves again
    rerender(board({ fen: after('e4'), lastMove: 'e2e4', best: 'e7e5' }))
    expect(animate).toHaveBeenCalledTimes(1)

    // A knight, seen from Black's side
    animate.mockClear()
    rerender(board({ fen: after('e4', 'Nf6'), lastMove: 'g8f6', orientation: 'black' }))
    expect(slides(animate)).toEqual(['bN@f6 from translate(-100%, 200%)'])
  })

  it("leave the board's own animation off, which slid pieces part of the way and then jumped", () => {
    stubMotion(true)
    const { rerender } = render(board())
    rerender(board({ fen: after('e4') }))
    expect(boards.options.length).toBeGreaterThan(0)
    for (const options of boards.options) expect(options).toMatchObject({ showAnimations: false })
  })

  it('stay still with reduced motion', () => {
    const animate = stubMotion(false)
    const { rerender } = render(board())
    rerender(board({ fen: after('e4') }))
    expect(animate).not.toHaveBeenCalled()
  })

  it("don't slide again when dropped on their square, but the castling rook does", () => {
    const animate = stubMotion(true)
    const ready = after('e4', 'e5', 'Nf3', 'Nc6', 'Bc4', 'Bc5')
    function Play() {
      const [fen, setFen] = useState(ready)
      return (
        <I18nProvider>
          <AnalysisBoard
            id="test"
            fen={fen}
            orientation="white"
            lastMove={null}
            best={null}
            score={null}
            interactive
            onMove={(from, to) => {
              const chess = new Chess(fen)
              chess.move({ from, to })
              setFen(chess.fen())
              return true
            }}
          />
        </I18nProvider>
      )
    }
    render(<Play />)
    const drop = (from: string, to: string) =>
      act(() => void boards.options.at(-1)!.onPieceDrop!({ piece: { pieceType: 'wK', isSparePiece: false, position: from }, sourceSquare: from, targetSquare: to }))

    drop('e1', 'g1')
    expect(slides(animate)).toEqual(['wR@f1 from translate(200%, 0%)'])
    expect(document.querySelector('[data-square="g1"] [data-moving-piece="wK"]')).toBeInTheDocument()

    animate.mockClear()
    drop('d7', 'd6')
    expect(animate).not.toHaveBeenCalled()
  })
})

describe('PieceMotion', () => {
  it('knows where each moved piece came from, once, and forgets a move when the next position comes', () => {
    const motion = new PieceMotion()
    motion.show(START, 'white', true)
    motion.show(after('d4'), 'white', true)
    expect(motion.take('d4', 'bP')).toBeNull()
    expect(motion.take('d4', 'wP')).toMatchObject({ x: 0, y: 2 })
    expect(motion.take('d4', 'wP')).toBeNull()

    motion.show(after('d4', 'd5'), 'white', true)
    motion.show(after('d4', 'd5', 'c4'), 'white', true)
    expect(motion.take('d5', 'bP')).toBeNull()
    expect(motion.take('c4', 'wP')).toMatchObject({ x: 0, y: 2 })
  })

  it('takes stepping back too, and nothing with animation off or the same position again', () => {
    const motion = new PieceMotion()
    motion.show(after('e4'), 'white', true)
    motion.show(START, 'white', true)
    expect(motion.take('e2', 'wP')).toMatchObject({ x: 0, y: -2 })
    motion.show(after('e4'), 'white', false)
    expect(motion.take('e4', 'wP')).toBeNull()
    motion.show(after('e4'), 'black', true)
    expect(motion.take('e4', 'wP')).toBeNull()
  })
})

describe('the evaluation bar', () => {
  const plus = (cp: number): Score => ({ cp })
  const bar = () => screen.queryByRole('img', { name: /from White's side/ })

  it("keeps the last evaluation while the engine starts over, so the board doesn't change width", () => {
    const { rerender } = render(board({ score: plus(40), bar: true }))
    expect(bar()).toHaveAccessibleName(en.analysis.evalBar('+0.4'))
    rerender(board({ fen: after('e4'), score: 'pending', bar: true }))
    expect(bar()).toHaveAccessibleName(en.analysis.evalBar('+0.4'))
    rerender(board({ fen: after('e4'), score: plus(-20), bar: true }))
    expect(bar()).toHaveAccessibleName(en.analysis.evalBar('−0.2'))
  })

  it('shows none on a position the engine may not look at, but keeps its place', () => {
    const { rerender } = render(board({ score: plus(40), bar: true }))
    rerender(board({ fen: after('e4'), score: null, bar: true }))
    expect(bar()).not.toBeInTheDocument()
    expect(screen.getByTestId('eval-bar-place')).toBeInTheDocument()
    // …and doesn't bring the old one back for the next
    rerender(board({ fen: after('e4', 'e5'), score: 'pending', bar: true }))
    expect(bar()).not.toBeInTheDocument()
    expect(screen.getByTestId('eval-bar-place')).toBeInTheDocument()
  })

  it('is not there at all without analysis', () => {
    render(board())
    expect(bar()).not.toBeInTheDocument()
    expect(screen.queryByTestId('eval-bar-place')).not.toBeInTheDocument()
  })
})
