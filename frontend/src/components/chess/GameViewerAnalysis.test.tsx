import { QueryClient, QueryClientProvider } from '@tanstack/react-query'
import { act, render, screen, waitFor, within } from '@testing-library/react'
import userEvent from '@testing-library/user-event'
import { beforeEach, describe, expect, it, vi } from 'vitest'
import { analysisApi, onlineApi } from '../../api/endpoints'
import type { SavedAnalysis } from '../../api/types'
import { positions, type EngineLine, type PositionEval } from '../../chess/analysis'
import { Engine } from '../../chess/engine'
import type { OpeningBook } from '../../chess/explorer'
import { positionKey } from '../../chess/fairPlay'
import { positionKey as openingKey } from '../../chess/openingKey'
import { en } from '../../i18n/en'
import { I18nProvider } from '../../i18n/I18nProvider'
import GameViewer from './GameViewer'

vi.mock('../../chess/engine', () => ({ Engine: { load: vi.fn() }, DEPTH: 14, ENGINE_NAME: 'Stockfish 18', LIVE_DEPTH: 18 }))
const book: { current: OpeningBook | undefined } = vi.hoisted(() => ({ current: undefined }))
vi.mock('../../chess/openingBook', () => ({ useOpeningBook: () => book.current }))
vi.mock('../../api/endpoints', () => ({
  analysisApi: { get: vi.fn(), save: vi.fn(), calibration: vi.fn() },
  onlineApi: { lockedPositions: vi.fn() },
}))

const a = en.analysis
const e = en.engine
const v = en.viewer
const r = en.review
const FOOLS_MATE = '1. f3 e5 2. g4 Qh4#'
const SANS = ['f3', 'e5', 'g4', 'Qh4#']

/** What our fake Stockfish says about each position of the fool's mate (the last one is mate: no engine). */
const SCRIPT: PositionEval[] = [
  { score: { cp: 20 }, best: 'e2e4' },
  { score: { cp: -50 }, best: 'e7e5' },
  { score: { cp: -40 }, best: 'b1c3' },
  { score: { mate: 1, by: 'b' }, best: 'd8h4' },
]
/** …and its live lines, whatever the position (only legal ones show). */
const LINES: EngineLine[] = [
  { rank: 1, depth: 16, score: { cp: 41 }, pv: ['b1c3', 'b8c6'] },
  { rank: 2, depth: 16, score: { cp: 22 }, pv: ['g1f3'] },
]

function fakeEngine() {
  const fens = positions(SANS).map((p) => p.fen)
  return {
    evaluate: vi.fn(async (fen: string): Promise<PositionEval> => SCRIPT[fens.indexOf(fen)] ?? { score: { cp: 0 }, best: null }),
    analyse: vi.fn(async (_fen: string, onLine: (l: EngineLine) => void) => LINES.forEach(onLine)),
    halt: vi.fn(async () => {}),
    terminate: vi.fn(),
  }
}

function setup(moves = FOOLS_MATE, gameId?: number) {
  localStorage.setItem('tf-lang', 'en')
  const client = new QueryClient({ defaultOptions: { queries: { retry: false } } })
  return render(
    <QueryClientProvider client={client}>
      <I18nProvider>
        <GameViewer gameId={gameId} moves={moves} orientation="white" whiteName="Kari" blackName="Ola" />
      </I18nProvider>
    </QueryClientProvider>,
  )
}

const saved = (evals: PositionEval[]): SavedAnalysis => ({
  gameId: 7,
  depth: 14,
  evals,
  white: { moves: 2, accuracy: 40 },
  black: { moves: 2, accuracy: 99 },
  analysedAt: '2026-11-20T10:00:00Z',
})

const analyse = () => screen.getByRole('button', { name: e.toggle })
const moveList = () => within(screen.getByRole('list', { name: en.moves.list }))
/** A move in the list: "e5", or once reviewed "e5, best". */
const moveName = (san: string) => new RegExp(`^${san.replace(/[+#]/g, '\\$&')}(, |$)`)
const labelled = (san: string, kind: keyof typeof r.classes) => r.moveLabel(san, r.classes[kind])

describe('analysing a game', () => {
  beforeEach(() => {
    localStorage.clear()
    vi.mocked(Engine.load).mockReset()
    vi.mocked(analysisApi.get).mockReset().mockResolvedValue(null)
    vi.mocked(onlineApi.lockedPositions).mockReset().mockResolvedValue({ version: 'none', keys: [] })
    vi.mocked(analysisApi.save).mockReset().mockImplementation(async (_id, _depth, evals) => saved(evals))
    vi.mocked(analysisApi.calibration).mockReset().mockResolvedValue({ samples: 3, minSamples: 30, intercept: null, slope: null, low: null, high: null })
    vi.spyOn(Element.prototype, 'getBoundingClientRect').mockReturnValue({
      x: 0, y: 0, top: 0, left: 0, bottom: 40, right: 40, width: 40, height: 40, toJSON: () => ({}),
    } as DOMRect)
  })

  it('is off until you ask for it, and the page stays simple', () => {
    setup()
    expect(analyse()).toHaveAttribute('aria-pressed', 'false')
    expect(Engine.load).not.toHaveBeenCalled()
    expect(screen.getByRole('table', { name: v.statsTitle })).toBeInTheDocument()
    expect(screen.queryByRole('img', { name: a.graph })).not.toBeInTheDocument()
    expect(screen.queryByRole('region', { name: e.title })).not.toBeInTheDocument()
  })

  it('uses one engine: first the review, then the position on the board', async () => {
    const engine = fakeEngine()
    vi.mocked(Engine.load).mockResolvedValue(engine as unknown as Engine)
    setup()
    await userEvent.click(analyse())
    expect(analyse()).toHaveAttribute('aria-pressed', 'true')

    // The review: a class for every move, the graph and accuracy
    const list = await screen.findByRole('list', { name: en.moves.list })
    await waitFor(() => expect(within(list).getByRole('button', { name: labelled('g4', 'blunder') })).toBeInTheDocument())
    expect(engine.evaluate).toHaveBeenCalledTimes(4) // the mated position needs no engine
    expect(within(list).getByRole('button', { name: labelled('e5', 'best') })).toBeInTheDocument()
    expect(screen.getByRole('img', { name: a.graph })).toBeInTheDocument()
    const summary = screen.getByRole('region', { name: r.title })
    const [kari, ola] = within(summary).getAllByTestId('summary-player')
    expect(kari).toHaveTextContent(/Kari.*Accuracy/)
    expect(ola).toHaveTextContent(/Ola.*Accuracy/)
    expect(Engine.load).toHaveBeenCalledTimes(1)

    // Then the live lines, for the position on the board
    await userEvent.click(within(list).getByRole('button', { name: moveName('e5') }))
    expect(screen.getByTestId('move-comment')).toHaveTextContent(r.best)
    expect(screen.getByTestId('coach-headline')).toHaveTextContent(r.headline.best('1... e5'))
    const lines = await screen.findByRole('list', { name: e.lines })
    expect(await within(lines).findByText('2. Nc3')).toBeInTheDocument()
    expect(screen.getByRole('img', { name: a.evalBar('+0.4') })).toBeInTheDocument()
    expect(engine.analyse).toHaveBeenLastCalledWith(positions(SANS)[2].fen, expect.any(Function))

    await userEvent.click(within(list).getByRole('button', { name: moveName('g4') }))
    expect(screen.getByTestId('viewer-status')).toHaveTextContent(v.afterMove('2. g4'))
    expect(screen.getByTestId('coach-headline')).toHaveTextContent(r.headline.blunder('2. g4'))
    expect(screen.getByTestId('move-comment')).toHaveTextContent(`${r.allowsMate(1)} ${r.bestWas('2. Nc3')}`)
    // …and its badge on the square the move went to
    expect(within(screen.getByTestId('board-badge')).getByRole('img', { name: r.classes.blunder })).toBeInTheDocument()

    // Off again: the engine stops
    await userEvent.click(analyse())
    expect(engine.terminate).toHaveBeenCalled()
    expect(screen.queryByRole('img', { name: a.graph })).not.toBeInTheDocument()
  })

  it('remembers the review on this device', async () => {
    vi.mocked(Engine.load).mockResolvedValue(fakeEngine() as unknown as Engine)
    const first = setup()
    await userEvent.click(analyse())
    await waitFor(() => expect(screen.getByRole('img', { name: a.graph })).toBeInTheDocument())
    first.unmount()

    const engine = fakeEngine()
    vi.mocked(Engine.load).mockResolvedValue(engine as unknown as Engine)
    setup() // analysis is still on: remembered too (shown once the list of locked positions is in)
    expect(await screen.findByRole('img', { name: a.graph })).toBeInTheDocument()
    // The game ends in mate, so step back to give the engine something to think about
    await userEvent.click(moveList().getByRole('button', { name: moveName('e5') }))
    await waitFor(() => expect(engine.analyse).toHaveBeenCalled())
    expect(engine.evaluate).not.toHaveBeenCalled()
  })

  it('lets you try your own moves', async () => {
    const engine = fakeEngine()
    vi.mocked(Engine.load).mockResolvedValue(engine as unknown as Engine)
    setup('1. e4 e5 2. Nf3 Nc6')
    await userEvent.click(analyse())
    await userEvent.click(moveList().getByRole('button', { name: moveName('e5') }))

    // The engine's choice is what was played: that's just the next move of the game
    const lines = await screen.findByRole('list', { name: e.lines })
    await userEvent.click(await within(lines).findByRole('button', { name: /2\. Nf3/ }))
    expect(screen.getByTestId('viewer-status')).toHaveTextContent(v.afterMove('2. Nf3'))

    // Something else starts your own line, which the engine follows
    await userEvent.click(screen.getByRole('button', { name: v.prev }))
    await userEvent.click(await within(await screen.findByRole('list', { name: e.lines })).findByRole('button', { name: /2\. Nc3/ }))
    expect(screen.getByTestId('viewer-line')).toHaveTextContent(e.variation('1... e5'))
    expect(screen.getByTestId('viewer-line')).toHaveTextContent('2. Nc3')
    await waitFor(() => expect(engine.analyse).toHaveBeenLastCalledWith(expect.stringContaining('2N5'), expect.any(Function)))

    // Tap a piece, then a square (for phones)
    const square = (id: string) => document.querySelector(`[data-square="${id}"]`) as HTMLElement
    await userEvent.click(square('g8'))
    await userEvent.click(square('f6'))
    expect(screen.getByTestId('viewer-line')).toHaveTextContent('2. Nc3 Nf6')

    // Back one move, then back to the game
    await userEvent.click(screen.getByRole('button', { name: v.prev }))
    expect(screen.getByTestId('viewer-line')).not.toHaveTextContent('Nf6')
    await userEvent.click(screen.getByRole('button', { name: e.backToGame }))
    expect(screen.queryByTestId('viewer-line')).not.toBeInTheDocument()
    expect(screen.getByTestId('viewer-status')).toHaveTextContent(v.afterMove('1... e5'))
  })

  it('keeps the evaluation bar beside the board while the engine starts over on your own move', async () => {
    const engine = fakeEngine()
    vi.mocked(Engine.load).mockResolvedValue(engine as unknown as Engine)
    setup()
    await userEvent.click(analyse())
    await screen.findByRole('img', { name: a.graph })
    await userEvent.click(moveList().getByRole('button', { name: moveName('e5') }))
    expect(await screen.findByRole('img', { name: a.evalBar('+0.4') })).toBeInTheDocument()

    // A move of your own: no review for it and the engine hasn't answered yet, but the bar (and with it the
    // board's width) stays, with the last evaluation, until it does
    const square = (id: string) => document.querySelector(`[data-square="${id}"]`) as HTMLElement
    await userEvent.click(square('b1'))
    await userEvent.click(square('c3'))
    expect(screen.getByTestId('viewer-line')).toHaveTextContent('2. Nc3')
    expect(screen.getByRole('img', { name: a.evalBar('+0.4') })).toBeInTheDocument()
    await waitFor(() => expect(engine.analyse).toHaveBeenLastCalledWith(expect.stringContaining('2N2P2'), expect.any(Function)))
    expect(await screen.findByRole('img', { name: /from White's side/ })).toBeInTheDocument()
  })

  it('says so when the engine can’t run here, and can try again', async () => {
    vi.mocked(Engine.load).mockRejectedValueOnce(new Error('no wasm'))
    setup()
    await userEvent.click(analyse())
    expect(await screen.findByText(a.failed)).toBeInTheDocument()
    vi.mocked(Engine.load).mockResolvedValue(fakeEngine() as unknown as Engine)
    await userEvent.click(analyse())
    await userEvent.click(analyse())
    await waitFor(() => expect(screen.getByRole('img', { name: a.graph })).toBeInTheDocument())
  })

  it('uses the review someone else saved, without running it again', async () => {
    vi.mocked(analysisApi.get).mockResolvedValue(saved(SCRIPT.concat([{ score: { mate: 0, by: 'b' }, best: null }])))
    const engine = fakeEngine()
    vi.mocked(Engine.load).mockResolvedValue(engine as unknown as Engine)
    setup(FOOLS_MATE, 7)
    await userEvent.click(analyse())
    const list = await screen.findByRole('list', { name: en.moves.list })
    await waitFor(() => expect(within(list).getByRole('button', { name: labelled('g4', 'blunder') })).toBeInTheDocument())
    expect(analysisApi.get).toHaveBeenCalledWith(7)
    expect(engine.evaluate).not.toHaveBeenCalled()
    expect(analysisApi.save).not.toHaveBeenCalled()
  })

  it('saves a review it made itself, for everyone else', async () => {
    vi.mocked(Engine.load).mockResolvedValue(fakeEngine() as unknown as Engine)
    setup(FOOLS_MATE, 7)
    await userEvent.click(analyse())
    await waitFor(() => expect(analysisApi.save).toHaveBeenCalledTimes(1))
    const [id, depth, evals] = vi.mocked(analysisApi.save).mock.calls[0]
    expect(id).toBe(7)
    expect(depth).toBe(14)
    expect(evals).toHaveLength(SANS.length + 1)
    expect(evals[0]).toEqual(SCRIPT[0])
  })

  it('still reviews in the browser when the server can’t be asked', async () => {
    vi.mocked(analysisApi.get).mockRejectedValue(new Error('offline'))
    const engine = fakeEngine()
    vi.mocked(Engine.load).mockResolvedValue(engine as unknown as Engine)
    setup(FOOLS_MATE, 7)
    await userEvent.click(analyse())
    // It asks once more first (a second later), then gives up on the server
    await waitFor(() => expect(screen.getByRole('img', { name: a.graph })).toBeInTheDocument(), { timeout: 5000 })
    expect(engine.evaluate).toHaveBeenCalled()
    expect(analysisApi.save).not.toHaveBeenCalled()
  })
})

describe('fair play: no engine on a position an online game being played is in', () => {
  const fens = positions(SANS).map((p) => p.fen)
  const locked = (...lockedFens: string[]) =>
    vi.mocked(onlineApi.lockedPositions).mockResolvedValue({ version: lockedFens.length.toString(), keys: lockedFens.map(positionKey) })
  const askedAbout = (fn: { mock: { calls: unknown[][] } }) => fn.mock.calls.map((c) => c[0])
  const square = (id: string) => document.querySelector(`[data-square="${id}"]`) as HTMLElement

  beforeEach(() => {
    localStorage.clear()
    vi.mocked(Engine.load).mockReset()
    vi.mocked(analysisApi.get).mockReset().mockResolvedValue(null)
    vi.mocked(analysisApi.save).mockReset().mockImplementation(async (_id, _depth, evals) => saved(evals))
    vi.mocked(analysisApi.calibration).mockReset().mockResolvedValue({ samples: 3, minSamples: 30, intercept: null, slope: null, low: null, high: null })
    vi.mocked(onlineApi.lockedPositions).mockReset().mockResolvedValue({ version: 'none', keys: [] })
    vi.spyOn(Element.prototype, 'getBoundingClientRect').mockReturnValue({
      x: 0, y: 0, top: 0, left: 0, bottom: 40, right: 40, width: 40, height: 40, toJSON: () => ({}),
    } as DOMRect)
  })

  it('the review skips a locked position, and the engine never sees it', async () => {
    locked(fens[2])
    const engine = fakeEngine()
    vi.mocked(Engine.load).mockResolvedValue(engine as unknown as Engine)
    setup(FOOLS_MATE, 7)
    await userEvent.click(analyse())

    expect(await screen.findByTestId('review-withheld')).toHaveTextContent(a.withheld(1))
    expect(askedAbout(engine.evaluate)).toEqual([fens[0], fens[1], fens[3]])
    // No accuracy or "played like" for a game with a gap; and a review with a gap isn't saved
    expect(screen.queryByTestId('review-summary')).not.toBeInTheDocument()
    expect(analysisApi.save).not.toHaveBeenCalled()

    // The moves into and out of the locked position get no class: no badge, nothing in their names
    const list = moveList()
    expect(list.getByRole('button', { name: 'e5' })).toBeInTheDocument()
    expect(list.getByRole('button', { name: 'g4' })).toBeInTheDocument()
    expect(list.getByRole('button', { name: labelled('f3', 'good') })).toBeInTheDocument()

    // On the locked position: why, and no evaluation, lines or class
    await userEvent.click(list.getByRole('button', { name: 'e5' }))
    expect(await screen.findByTestId('engine-withheld')).toHaveTextContent(e.withheld)
    expect(screen.getByTestId('move-comment')).toHaveTextContent(r.notAnalysed)
    expect(screen.queryByTestId('board-badge')).not.toBeInTheDocument()
    expect(screen.getByTestId('coach')).not.toHaveAttribute('data-class')
    expect(screen.queryByRole('button', { name: r.showBest })).not.toBeInTheDocument()
    expect(screen.queryByRole('list', { name: e.lines })).not.toBeInTheDocument()
    expect(screen.queryByRole('img', { name: /from White's side/ })).not.toBeInTheDocument()
    await new Promise((r) => setTimeout(r, 400))
    expect(askedAbout(engine.analyse)).not.toContain(fens[2])

    // One move earlier the engine is on as usual
    await userEvent.click(list.getByRole('button', { name: moveName('f3') }))
    await waitFor(() => expect(askedAbout(engine.analyse)).toContain(fens[1]))
    expect(screen.queryByTestId('engine-withheld')).not.toBeInTheDocument()
    expect(askedAbout(engine.evaluate)).not.toContain(fens[2])
  })

  it('a line of your own into a locked position gets the message, not the engine', async () => {
    const afterE4E5 = 'rnbqkbnr/pppp1ppp/8/4p3/4P3/8/PPPP1PPP/RNBQKBNR w KQkq - 0 2'
    locked(afterE4E5)
    const engine = fakeEngine()
    vi.mocked(Engine.load).mockResolvedValue(engine as unknown as Engine)
    setup()
    await userEvent.click(analyse())
    await screen.findByRole('img', { name: a.graph })
    await userEvent.click(screen.getByRole('button', { name: v.start }))
    await userEvent.click(square('e2'))
    await userEvent.click(square('e4'))
    await userEvent.click(square('e7'))
    await userEvent.click(square('e5'))
    expect(screen.getByTestId('viewer-line')).toHaveTextContent('1. e4 e5')
    expect(await screen.findByTestId('engine-withheld')).toHaveTextContent(e.withheld)
    await new Promise((r) => setTimeout(r, 400))
    expect(askedAbout(engine.analyse).some((fen) => positionKey(fen as string) === positionKey(afterE4E5))).toBe(false)
    expect(askedAbout(engine.evaluate).some((fen) => positionKey(fen as string) === positionKey(afterE4E5))).toBe(false)
  })

  it('evaluates nothing until the list has come (fail closed)', async () => {
    vi.mocked(onlineApi.lockedPositions).mockReturnValue(new Promise(() => {}))
    const engine = fakeEngine()
    vi.mocked(Engine.load).mockResolvedValue(engine as unknown as Engine)
    setup()
    await userEvent.click(analyse())
    await waitFor(() => expect(Engine.load).toHaveBeenCalled())
    await new Promise((r) => setTimeout(r, 600))
    expect(engine.evaluate).not.toHaveBeenCalled()
    expect(engine.analyse).not.toHaveBeenCalled()
    expect(screen.getByText(e.starting)).toBeInTheDocument()
    expect(screen.queryByRole('img', { name: a.graph })).not.toBeInTheDocument()
  })

  it('stays off when the list can’t be fetched, and says so', async () => {
    vi.mocked(onlineApi.lockedPositions).mockRejectedValue(new Error('offline'))
    const engine = fakeEngine()
    vi.mocked(Engine.load).mockResolvedValue(engine as unknown as Engine)
    setup()
    await userEvent.click(analyse())
    expect(await screen.findByText(e.withheldUnknown, {}, { timeout: 4000 })).toBeInTheDocument()
    expect(engine.evaluate).not.toHaveBeenCalled()
    expect(engine.analyse).not.toHaveBeenCalled()
  })

  it('hides a locked position in a review saved before, and in one remembered on this device', async () => {
    locked(fens[1])
    vi.mocked(analysisApi.get).mockResolvedValue(saved(SCRIPT.concat([{ score: { mate: 0, by: 'b' }, best: null }])))
    const engine = fakeEngine()
    vi.mocked(Engine.load).mockResolvedValue(engine as unknown as Engine)
    setup(FOOLS_MATE, 7)
    await userEvent.click(analyse())
    expect(await screen.findByTestId('review-withheld')).toHaveTextContent(a.withheld(1))
    await userEvent.click(moveList().getByRole('button', { name: 'f3' }))
    expect(screen.getByTestId('move-comment')).toHaveTextContent(r.notAnalysed)
    expect(screen.queryByRole('img', { name: /from White's side/ })).not.toBeInTheDocument()
    expect(engine.evaluate).not.toHaveBeenCalled()
  })
})

describe('the game review: classes, coach, summary and key moments', () => {
  // The scholar's mate: 2.Qh5 is an inaccuracy, 3...Nf6?? allows mate, 1.e4 e5 are book
  const MATE = '1. e4 e5 2. Qh5 Nc6 3. Bc4 Nf6 4. Qxf7#'
  const MATE_SANS = ['e4', 'e5', 'Qh5', 'Nc6', 'Bc4', 'Nf6', 'Qxf7#']
  const mateFens = positions(MATE_SANS).map((p) => p.fen)
  const MATE_SCRIPT: PositionEval[] = [
    { score: { cp: 30 }, best: 'e2e4', second: { cp: 25 } },
    { score: { cp: 30 }, best: 'e7e5', second: { cp: 35 } },
    { score: { cp: 30 }, best: 'g1f3', second: { cp: 20 } },
    // 2...Nc6 is the only move that keeps Black's edge
    { score: { cp: -100 }, best: 'b8c6', second: { cp: 350 } },
    { score: { cp: -90 }, best: 'f1c4', second: { cp: -120 } },
    // Black must defend f7: 3...g6 is the only move (everything else is far worse)
    { score: { cp: -60 }, best: 'g7g6', second: { cp: 300 } },
    { score: { mate: 1, by: 'w' }, best: 'h5f7', second: { cp: 200 } },
  ]
  const BEST_LINE = ['g7g6', 'h5f3', 'g8f6']

  function mateEngine() {
    return {
      evaluate: vi.fn(async (fen: string): Promise<PositionEval> => MATE_SCRIPT[mateFens.indexOf(fen)] ?? { score: { cp: 0 }, best: null }),
      analyse: vi.fn(async (fen: string, onLine: (l: EngineLine) => void) => {
        onLine(fen === mateFens[5] ? { rank: 1, depth: 18, score: { cp: -60 }, pv: BEST_LINE } : LINES[0])
      }),
      halt: vi.fn(async () => {}),
      terminate: vi.fn(),
    }
  }

  beforeEach(() => {
    localStorage.clear()
    book.current = undefined
    vi.mocked(Engine.load).mockReset()
    vi.mocked(analysisApi.get).mockReset().mockResolvedValue(null)
    vi.mocked(onlineApi.lockedPositions).mockReset().mockResolvedValue({ version: 'none', keys: [] })
    vi.mocked(analysisApi.save).mockReset().mockImplementation(async (_id, _depth, evals) => saved(evals))
    vi.mocked(analysisApi.calibration).mockReset().mockResolvedValue({ samples: 3, minSamples: 30, intercept: null, slope: null, low: null, high: null })
    vi.spyOn(Element.prototype, 'getBoundingClientRect').mockReturnValue({
      x: 0, y: 0, top: 0, left: 0, bottom: 40, right: 40, width: 40, height: 40, toJSON: () => ({}),
    } as DOMRect)
  })

  async function reviewed(moves = MATE) {
    const engine = mateEngine()
    vi.mocked(Engine.load).mockResolvedValue(engine as unknown as Engine)
    setup(moves)
    await userEvent.click(analyse())
    await waitFor(() => expect(screen.getByTestId('coach')).toBeInTheDocument())
    return engine
  }

  it('shows every move’s class in the list, on the board and in the coach, with book moves from the opening list', async () => {
    book.current = { [openingKey(mateFens[1])]: ['B00', "King's Pawn Game"], [openingKey(mateFens[2])]: ['C20', "King's Pawn Game"] }
    await reviewed()
    const list = moveList()
    expect(list.getByRole('button', { name: labelled('e4', 'book') })).toBeInTheDocument()
    expect(list.getByRole('button', { name: labelled('e5', 'book') })).toBeInTheDocument()
    expect(list.getByRole('button', { name: labelled('Qh5', 'inaccuracy') })).toBeInTheDocument()
    expect(list.getByRole('button', { name: labelled('Nf6', 'blunder') })).toBeInTheDocument()
    expect(list.getByRole('button', { name: labelled('Qxf7#', 'best') })).toBeInTheDocument()

    // The game opens at its end: the mate is the best move
    expect(screen.getByTestId('coach')).toHaveAttribute('data-class', 'best')
    expect(within(screen.getByTestId('board-badge')).getByRole('img', { name: r.classes.best })).toBeInTheDocument()

    await userEvent.click(list.getByRole('button', { name: moveName('e5') }))
    expect(screen.getByTestId('coach-headline')).toHaveTextContent(r.headline.book('1... e5'))
    expect(screen.getByTestId('move-comment')).toHaveTextContent(r.book("King's Pawn Game"))
    // The coach's words are announced while stepping
    expect(screen.getByTestId('coach-headline').closest('[aria-live="polite"]')).not.toBeNull()

    await userEvent.click(list.getByRole('button', { name: moveName('Qh5') }))
    expect(screen.getByTestId('coach-headline')).toHaveTextContent(r.headline.inaccuracy('2. Qh5'))
    expect(screen.getByTestId('move-comment')).toHaveTextContent(r.bestWas('2. Nf3'))
    expect(within(screen.getByTestId('board-badge')).getByRole('img', { name: r.classes.inaccuracy })).toBeInTheDocument()
  })

  it('jumps between mistakes, and from the key moments and the graph’s dots', async () => {
    await reviewed()
    const prev = () => screen.getByRole('button', { name: r.prevError })
    const next = () => screen.getByRole('button', { name: r.nextError })
    expect(next()).toBeDisabled()
    await userEvent.click(prev())
    expect(screen.getByTestId('coach-headline')).toHaveTextContent(r.headline.blunder('3... Nf6'))
    expect(screen.getByTestId('move-comment')).toHaveTextContent(`${r.allowsMate(1)} ${r.bestWas('3... g6')}`)
    await userEvent.click(prev())
    expect(screen.getByTestId('coach-headline')).toHaveTextContent(r.headline.inaccuracy('2. Qh5'))
    expect(prev()).toBeDisabled()
    await userEvent.click(next())
    expect(screen.getByTestId('coach-headline')).toHaveTextContent('3... Nf6')

    // Key moments: the biggest swings, to jump to
    const moments = within(screen.getByRole('region', { name: r.keyMoments }))
    await userEvent.click(screen.getByRole('button', { name: v.start }))
    await userEvent.click(moments.getByRole('button', { name: /3\.\.\. Nf6/ }))
    expect(screen.getByTestId('coach-headline')).toHaveTextContent(r.headline.blunder('3... Nf6'))

    // A dot on the graph goes to its move
    await userEvent.click(screen.getByRole('button', { name: v.start }))
    const dot = document.querySelector('[data-ply="6"]')!
    expect(dot).toHaveAttribute('data-class', 'blunder')
    await userEvent.click(dot)
    expect(screen.getByTestId('coach-headline')).toHaveTextContent('3... Nf6')
  })

  it('counts each player’s moves by class in the summary', async () => {
    await reviewed()
    const summary = screen.getByRole('region', { name: r.title })
    await userEvent.click(within(summary).getByRole('button', { name: r.showDetails }))
    const table = within(summary).getByRole('table', { name: r.details })
    const row = (kind: keyof typeof r.classes) => within(table).getByRole('row', { name: new RegExp(r.classes[kind]) })
    expect(row('blunder')).toHaveTextContent(/^0.*1$/)
    expect(row('inaccuracy')).toHaveTextContent(/^1.*0$/)
    expect(row('best')).toHaveTextContent(/^3.*1$/) // e4 Bc4 Qxf7# | e5
    expect(row('great')).toHaveTextContent(/^0.*1$/) // Nc6
    expect(within(summary).getByRole('button', { name: r.hideDetails })).toHaveAttribute('aria-expanded', 'true')
  })

  it('shows the best move as an arrow, and plays the best line on the board, then goes back to the game', async () => {
    const engine = await reviewed()
    await userEvent.click(screen.getByRole('button', { name: r.prevError }))
    const show = screen.getByRole('button', { name: r.showBest })
    expect(show).toHaveAttribute('aria-pressed', 'false')
    await userEvent.click(show)
    expect(screen.getByRole('button', { name: r.hideBest })).toHaveAttribute('aria-pressed', 'true')
    expect(screen.getByText(r.showingBest('3... g6'))).toBeInTheDocument()

    await userEvent.click(screen.getByRole('button', { name: r.playLine }))
    expect(engine.analyse).toHaveBeenCalledWith(mateFens[5], expect.any(Function), expect.objectContaining({ lines: 1 }))
    // From where the move was played, one move at a time (not the move undone and another played in one go)
    expect(await screen.findByTestId('viewer-line')).toHaveTextContent(r.playingLine)
    expect(screen.getByTestId('viewer-line')).not.toHaveTextContent('g6')
    // …each move shown as an arrow first, then played along it
    const arrow = () => document.querySelector('marker[id^="game-viewer-arrowhead-"]')?.id
    expect(arrow()).toMatch(/g7-g6$/)
    await waitFor(() => expect(screen.getByTestId('viewer-line')).toHaveTextContent(/3\.\.\. g6$/))
    expect(arrow()).toMatch(/h5-f3$/)
    await waitFor(() => expect(screen.getByTestId('viewer-line')).toHaveTextContent('3... g6 4. Qf3 Nf6'), { timeout: 3000 })
    await userEvent.click(screen.getByRole('button', { name: e.backToGame }))
    expect(screen.getByTestId('coach-headline')).toHaveTextContent('3... Nf6')
  })

  it('moving on while the engine looks for the best line cancels it: the board stays where you went', async () => {
    const engine = await reviewed()
    await userEvent.click(screen.getByRole('button', { name: r.prevError }))
    let fail: (e: Error) => void = () => {}
    engine.analyse.mockImplementationOnce(() => new Promise((_, reject) => (fail = reject)))
    await userEvent.click(screen.getByRole('button', { name: r.playLine }))
    await userEvent.click(screen.getByRole('button', { name: v.next }))
    const there = screen.getByTestId('coach-headline').textContent
    await act(async () => fail(new Error('stopped')))
    expect(screen.queryByTestId('viewer-line')).not.toBeInTheDocument()
    expect(screen.getByTestId('coach-headline').textContent).toBe(there)
  })

  it('a review saved before only moves were spotted still shows, and analysing again finds them without changing the scores', async () => {
    const old = MATE_SCRIPT.map(({ score, best }) => ({ score, best })).concat([{ score: { mate: 0, by: 'w' }, best: null }])
    vi.mocked(analysisApi.get).mockResolvedValue({ ...saved(old), white: { moves: 4, accuracy: 90 }, black: { moves: 3, accuracy: 50 } })
    const engine = mateEngine()
    vi.mocked(Engine.load).mockResolvedValue(engine as unknown as Engine)
    setup(MATE, 7)
    await userEvent.click(analyse())
    const list = await screen.findByRole('list', { name: en.moves.list })
    await waitFor(() => expect(within(list).getByRole('button', { name: labelled('Nf6', 'blunder') })).toBeInTheDocument())
    expect(engine.evaluate).not.toHaveBeenCalled()
    // 2...Nc6 is the only move, but without the second-best score it's just the best move
    expect(within(list).getByRole('button', { name: labelled('Nc6', 'best') })).toBeInTheDocument()
    const accuracy = within(screen.getByRole('region', { name: r.title })).getAllByTestId('summary-player')[1].textContent

    await userEvent.click(within(screen.getByTestId('older-review')).getByRole('button', { name: r.reanalyse }))
    await waitFor(() => expect(within(list).getByRole('button', { name: labelled('Nc6', 'great') })).toBeInTheDocument())
    expect(screen.queryByTestId('older-review')).not.toBeInTheDocument()
    expect(engine.evaluate).toHaveBeenCalled()
    expect(analysisApi.save).not.toHaveBeenCalled() // the saved one stays
    expect(within(screen.getByRole('region', { name: r.title })).getAllByTestId('summary-player')[1].textContent).toBe(accuracy)
  })
})
