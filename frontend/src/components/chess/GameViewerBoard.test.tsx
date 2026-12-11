// How often the game viewer's board is drawn while you explore with the engine on: not for every thought of
// the engine, and once per move of yours, with the new position at once (see pieceMotion.tsx for the slide).
import { QueryClient, QueryClientProvider } from '@tanstack/react-query'
import { act, render, screen } from '@testing-library/react'
import userEvent from '@testing-library/user-event'
import type { ChessboardOptions } from 'react-chessboard'
import { beforeEach, describe, expect, it, vi } from 'vitest'
import { analysisApi, onlineApi } from '../../api/endpoints'
import type { EngineLine, PositionEval } from '../../chess/analysis'
import { Engine } from '../../chess/engine'
import { en } from '../../i18n/en'
import { I18nProvider } from '../../i18n/I18nProvider'
import GameViewer from './GameViewer'

vi.mock('../../chess/engine', () => ({ Engine: { load: vi.fn() }, DEPTH: 14, ENGINE_NAME: 'Stockfish 18', LIVE_DEPTH: 18 }))
vi.mock('../../chess/openingBook', () => ({ useOpeningBook: () => undefined }))
vi.mock('../../api/endpoints', () => ({
  analysisApi: { get: vi.fn(), save: vi.fn(), calibration: vi.fn() },
  onlineApi: { lockedPositions: vi.fn() },
}))

// Every render of the board, with its options (the real board still draws)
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

/** The engine thinks deeper, twice, about whatever position: the same best move, a new score each time. */
const thoughts = vi.hoisted(() => ({ next: [] as (() => void)[] }))
function fakeEngine() {
  return {
    evaluate: vi.fn(async (): Promise<PositionEval> => ({ score: { cp: 10 }, best: 'e2e4' })),
    analyse: vi.fn(async (fen: string, onLine: (l: EngineLine) => void) => {
      const best = fen.includes(' w ') ? 'g1f3' : 'g8f6'
      onLine({ rank: 1, depth: 10, score: { cp: 30 }, pv: [best] })
      thoughts.next.push(() => onLine({ rank: 1, depth: 12, score: { cp: 50 }, pv: [best] }))
    }),
    halt: vi.fn(async () => {}),
    terminate: vi.fn(),
  }
}

const wait = (ms: number) => act(() => new Promise((r) => setTimeout(r, ms)))
const square = (id: string) => document.querySelector(`[data-square="${id}"]`) as HTMLElement
const last = () => boards.options.at(-1)!

beforeEach(() => {
  localStorage.setItem('tf-lang', 'en')
  localStorage.setItem('tf-analysis-mode', 'on')
  boards.options = []
  thoughts.next = []
  vi.mocked(analysisApi.get).mockResolvedValue(null)
  vi.mocked(analysisApi.save).mockReset()
  vi.mocked(analysisApi.calibration).mockResolvedValue({ samples: 3, minSamples: 30, intercept: null, slope: null, low: null, high: null })
  vi.mocked(onlineApi.lockedPositions).mockResolvedValue({ version: 'none', keys: [] })
  vi.mocked(Engine.load).mockResolvedValue(fakeEngine() as unknown as Engine)
  vi.spyOn(Element.prototype, 'getBoundingClientRect').mockReturnValue({
    x: 0, y: 0, top: 0, left: 0, bottom: 40, right: 40, width: 40, height: 40, toJSON: () => ({}),
  } as DOMRect)
})

describe('the game viewer board while exploring', () => {
  it('is drawn once per move, with the new position at once, and not again for each thought of the engine', async () => {
    render(
      <QueryClientProvider client={new QueryClient({ defaultOptions: { queries: { retry: false } } })}>
        <I18nProvider>
          <GameViewer moves="1. e4 e5" orientation="white" whiteName="Kari" blackName="Ola" />
        </I18nProvider>
      </QueryClientProvider>,
    )
    // Reviewed, and the engine's first thought about the final position: its arrow on the board
    await screen.findByRole('img', { name: en.analysis.graph })
    await vi.waitFor(() => expect(last().arrows).toEqual([expect.objectContaining({ startSquare: 'g1', endSquare: 'f3' })]), { timeout: 3000 })
    expect(screen.getByRole('img', { name: en.analysis.evalBar('+0.3') })).toBeInTheDocument()

    // The engine thinks deeper (same move, a new score): the panel changes, the board isn't drawn again
    const drawn = boards.options.length
    const arrows = last().arrows
    act(() => thoughts.next.shift()?.())
    await wait(400)
    expect(screen.getByRole('img', { name: en.analysis.evalBar('+0.5') })).toBeInTheDocument()
    expect(boards.options.length).toBe(drawn)
    expect(last().arrows).toBe(arrows)

    // A move of your own, tapped: one render picks the piece up, one shows the move (and the board's own
    // animation stays off: the pieces slide themselves)
    const before = boards.options.length
    await userEvent.click(square('g1'))
    await userEvent.click(square('f3'))
    expect(screen.getByTestId('viewer-line')).toHaveTextContent('2. Nf3')
    const positions = boards.options.slice(before - 1).map((o) => o.position)
    expect(new Set(positions).size).toBe(2)
    expect(positions.at(-1)).toMatch(/5N2\/.* b /)
    expect(boards.options.length - before).toBeLessThanOrEqual(3)
    expect(boards.options.every((o) => o.showAnimations === false)).toBe(true)

    // The engine's first thought about it brings the new arrow: one more render, and that's all
    await wait(700)
    expect(last().arrows).toEqual([expect.objectContaining({ startSquare: 'g8', endSquare: 'f6' })])
    const settled = boards.options.length
    act(() => thoughts.next.shift()?.())
    await wait(400)
    expect(boards.options.length).toBe(settled)
  })
})
