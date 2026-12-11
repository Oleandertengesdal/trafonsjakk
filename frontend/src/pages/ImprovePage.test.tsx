import { QueryClient, QueryClientProvider } from '@tanstack/react-query'
import { act, fireEvent, render, screen, waitFor, within } from '@testing-library/react'
import userEvent from '@testing-library/user-event'
import { Chess } from 'chess.js'
import { MemoryRouter } from 'react-router'
import { beforeEach, describe, expect, it, vi } from 'vitest'
import { ApiError } from '../api/client'
import { analysisApi, gamesApi, improveApi, onlineApi } from '../api/endpoints'
import type { ImproveOverview, Mistake, SavedAnalysis } from '../api/types'
import { positions, type PositionEval } from '../chess/analysis'
import { Engine } from '../chess/engine'
import { positionKey } from '../chess/fairPlay'
import { en } from '../i18n/en'
import { I18nProvider } from '../i18n/I18nProvider'
import { kari, ola, pendingGame, player } from '../test/fixtures'
import { ImprovePage } from './ImprovePage'

vi.mock('../chess/engine', () => ({ Engine: { load: vi.fn() }, DEPTH: 14 }))
vi.mock('../api/endpoints', () => ({
  improveApi: { overview: vi.fn(), attempt: vi.fn() },
  analysisApi: { save: vi.fn() },
  gamesApi: { get: vi.fn() },
  onlineApi: { lockedPositions: vi.fn(async () => ({ version: 'none', keys: [] })) },
}))

const i = en.improve
const per = (n: number) => `${n}%`
const nils = player(3, 'Nils Berg')

/** White to move after 1. e4 e5 2. Bc4 Nc6 3. Qh5 Nf6??; you played 4. d3 and missed Qxf7#. */
const SCHOLAR = 'r1bqkb1r/pppp1ppp/2n2n2/4p2Q/2B1P3/8/PPPP1PPP/RNB1K1NR w KQkq - 4 4'
/** Black to move after 1. e4; you played 1... f6. */
const AFTER_E4 = 'rnbqkbnr/pppppppp/8/8/4P3/8/PPPP1PPP/RNBQKBNR b KQkq - 0 1'

const mistake = (over: Partial<Mistake> = {}): Mistake => ({
  gameId: 11,
  ply: 7,
  fen: SCHOLAR,
  lastMove: 'g8f6',
  colour: 'WHITE',
  judgement: 'BLUNDER',
  played: { uci: 'd2d3', san: 'd3' },
  best: { uci: 'h5f7', san: 'Qxf7#' },
  winBefore: 100,
  winAfter: 62,
  opponent: ola,
  playedAt: '2026-11-12T18:00:00Z',
  attempts: 0,
  solved: false,
  ...over,
})

const blunder = mistake()
const blackMistake = mistake({
  gameId: 12,
  ply: 2,
  fen: AFTER_E4,
  lastMove: 'e2e4',
  colour: 'BLACK',
  judgement: 'MISTAKE',
  played: { uci: 'f7f6', san: 'f6' },
  best: { uci: 'e7e5', san: 'e5' },
  winBefore: 48,
  winAfter: 30,
  opponent: kari,
  playedAt: '2026-10-02T18:00:00Z',
})
const solvedOne = mistake({ gameId: 13, ply: 20, judgement: 'MISTAKE', opponent: nils, solved: true, attempts: 2 })

const overview = (over: Partial<ImproveOverview> = {}): ImproveOverview => ({
  mistakes: [blunder, blackMistake, solvedOne],
  analysedGames: 4,
  unanalysed: [],
  ...over,
})

const fenAfter = (fen: string, san: string) => {
  const c = new Chess(fen)
  c.move(san)
  return c.fen()
}

/** What our fake Stockfish thinks of the positions after your moves (White's side); 0 otherwise. */
const SCORES: Record<string, PositionEval> = {
  [fenAfter(SCHOLAR, 'Nc3')]: { score: { cp: 50 }, best: 'f6h5' },
  [fenAfter(AFTER_E4, 'c5')]: { score: { cp: 30 }, best: 'g1f3' },
  [fenAfter(AFTER_E4, 'g5')]: { score: { cp: 150 }, best: 'd2d4' },
}

function fakeEngine(evaluate = async (fen: string): Promise<PositionEval> => SCORES[fen] ?? { score: { cp: 0 }, best: null }) {
  return { evaluate: vi.fn(evaluate), analyse: vi.fn(), halt: vi.fn(async () => {}), terminate: vi.fn() }
}

function setup() {
  localStorage.setItem('tf-lang', 'en')
  const client = new QueryClient({ defaultOptions: { queries: { retry: false } } })
  return render(
    <QueryClientProvider client={client}>
      <I18nProvider>
        <MemoryRouter>
          <ImprovePage />
        </MemoryRouter>
      </I18nProvider>
    </QueryClientProvider>,
  )
}

const list = () => screen.findByRole('list', { name: i.list })
const typeMove = async (move: string) => {
  await userEvent.type(screen.getByRole('textbox', { name: i.typeMove }), move)
  await userEvent.click(screen.getByRole('button', { name: i.play }))
}
const openExercise = async (opponent: string, move: number) => {
  await list()
  await userEvent.click(screen.getByRole('button', { name: i.trainLabel(String(move), opponent) }))
  return screen.findByRole('heading', { name: new RegExp(i.against(opponent)) })
}

describe('ImprovePage', () => {
  let engine: ReturnType<typeof fakeEngine>

  beforeEach(() => {
    localStorage.clear()
    engine = fakeEngine()
    vi.mocked(Engine.load).mockReset().mockResolvedValue(engine as unknown as Engine)
    vi.mocked(improveApi.overview).mockReset().mockResolvedValue(overview())
    vi.mocked(improveApi.attempt)
      .mockReset()
      .mockImplementation(async (gameId, ply, solved) => {
        const m = [blunder, blackMistake, solvedOne].find((x) => x.gameId === gameId && x.ply === ply)!
        return { ...m, solved: m.solved || solved, attempts: m.attempts + 1 }
      })
    vi.mocked(analysisApi.save).mockReset()
    vi.mocked(gamesApi.get).mockReset()
    vi.mocked(onlineApi.lockedPositions).mockReset().mockResolvedValue({ version: 'none', keys: [] })
    vi.spyOn(Element.prototype, 'getBoundingClientRect').mockReturnValue({
      x: 0, y: 0, top: 0, left: 0, bottom: 40, right: 40, width: 40, height: 40, toJSON: () => ({}),
    } as DOMRect)
  })

  describe('the overview', () => {
    it('counts the mistakes and the progress, and lists the exercises with their context, unsolved first', async () => {
      setup()
      const rows = within(await list()).getAllByRole('listitem')
      expect(screen.getByText(i.summary(3, 4))).toBeInTheDocument()
      expect(screen.getByRole('progressbar', { name: i.progressLabel })).toHaveAttribute('aria-valuetext', i.progress(1, 3))

      expect(rows).toHaveLength(3)
      expect(rows[0]).toHaveTextContent(i.against('Ola Hansen'))
      expect(rows[0]).toHaveTextContent(en.analysis.judgement.blunder)
      expect(rows[0]).toHaveTextContent('12 Nov 2026')
      expect(rows[0]).toHaveTextContent(i.youHad(en.common.white))
      expect(rows[0]).toHaveTextContent(i.moveNumber(4))
      expect(within(rows[0]).getByRole('link', { name: i.seeGame })).toHaveAttribute('href', '/games/11')
      expect(rows[1]).toHaveTextContent(en.analysis.judgement.mistake)
      expect(rows[1]).toHaveTextContent(i.youHad(en.common.black))
      expect(rows[1]).toHaveTextContent(i.moveNumber(1))
      expect(rows[2]).toHaveTextContent(i.against('Nils Berg'))
      expect(rows[2]).toHaveTextContent(i.solved)
      expect(rows[0]).not.toHaveTextContent(i.solved)
      // Nothing to analyse: no engine started
      expect(Engine.load).not.toHaveBeenCalled()
    })

    it('filters: blunders only, not yet solved', async () => {
      setup()
      await list()
      await userEvent.click(screen.getByRole('radio', { name: i.filterBlunders }))
      expect(within(await list()).getAllByRole('listitem')).toHaveLength(1)
      await userEvent.click(screen.getByRole('radio', { name: i.filterUnsolved }))
      const rows = within(await list()).getAllByRole('listitem')
      expect(rows).toHaveLength(2)
      expect(rows.map((r) => r.textContent)).not.toContain(expect.stringContaining('Nils Berg'))
    })

    it('says so when every exercise is solved', async () => {
      vi.mocked(improveApi.overview).mockResolvedValue(overview({ mistakes: [solvedOne] }))
      setup()
      await list()
      await userEvent.click(screen.getByRole('radio', { name: i.filterUnsolved }))
      expect(screen.getByText(i.allSolved)).toBeInTheDocument()
    })
  })

  describe('an exercise', () => {
    it('shows the position from your side, says what you played, and the engine’s move is right', async () => {
      setup()
      await list()
      await userEvent.click(screen.getByRole('button', { name: i.start }))
      expect(await screen.findByText(i.prompt('4. d3', true))).toBeInTheDocument()
      expect(screen.getByText(i.counter(1, 3))).toBeInTheDocument()
      expect(screen.getByRole('link', { name: i.seeGame })).toHaveAttribute('href', '/games/11')
      // The opponent's last move is marked on the board, White at the bottom
      await waitFor(() => expect(document.querySelector('[data-square="g8"] [data-last-move]')).not.toBeNull())
      expect(document.querySelector('[data-square]')?.getAttribute('data-square')).toBe('a8')

      await typeMove('Qxf7#')
      expect(await screen.findByText(i.right('Qxf7#'))).toBeInTheDocument()
      expect(improveApi.attempt).toHaveBeenCalledTimes(1)
      expect(improveApi.attempt).toHaveBeenCalledWith(11, 7, true)
      expect(engine.evaluate).not.toHaveBeenCalled()

      // Next: the black exercise, from Black's side
      await userEvent.click(screen.getByRole('button', { name: i.next }))
      expect(await screen.findByText(i.prompt('1... f6', false))).toBeInTheDocument()
      expect(screen.getByText(i.counter(2, 3))).toBeInTheDocument()
      await waitFor(() => expect(document.querySelector('[data-square]')?.getAttribute('data-square')).toBe('h1'))
      expect(improveApi.attempt).toHaveBeenCalledTimes(1)
    })

    it('takes moves on the board too', async () => {
      setup()
      await openExercise('Ola Hansen', 4)
      const square = async (sq: string) => {
        await waitFor(() => expect(document.querySelector(`[data-square="${sq}"]`)).not.toBeNull())
        return document.querySelector(`[data-square="${sq}"]`)!
      }
      const from = await square('h5')
      act(() => void fireEvent.click(from))
      const to = await square('f7')
      act(() => void fireEvent.click(to))
      expect(await screen.findByText(i.right('Qxf7#'))).toBeInTheDocument()
      expect(document.querySelector('[data-square="f7"] [data-mark="right"]')).not.toBeNull()
    })

    it('asks the engine about another move: close to the best counts as solved, and shows the engine’s move', async () => {
      setup()
      await openExercise('Kari Nordmann', 1)
      await typeMove('c5')
      expect(await screen.findByText(i.good('c5', '1... e5'))).toBeInTheDocument()
      expect(engine.evaluate).toHaveBeenCalledWith(fenAfter(AFTER_E4, 'c5'))
      expect(improveApi.attempt).toHaveBeenCalledWith(12, 2, true)
      expect(screen.queryByRole('button', { name: i.tryAgain })).not.toBeInTheDocument()
    })

    it('shows that it is checking while the engine thinks', async () => {
      let answer: (e: PositionEval) => void = () => {}
      engine.evaluate.mockImplementation(() => new Promise((resolve) => (answer = resolve)))
      setup()
      await openExercise('Kari Nordmann', 1)
      await typeMove('c5')
      expect(await screen.findByText(i.checking)).toBeInTheDocument()
      expect(screen.getByRole('textbox', { name: i.typeMove })).toBeDisabled()
      await act(async () => answer({ score: { cp: 30 }, best: null }))
      expect(await screen.findByText(i.good('c5', '1... e5'))).toBeInTheDocument()
    })

    it('explains a wrong move, lets you try again, and reports only the first result', async () => {
      setup()
      await openExercise('Kari Nordmann', 1)
      await typeMove('g5')
      // 1.5 pawns for White: about 37% for Black, from 48%
      expect(await screen.findByText(i.wrong('g5', per(48), per(37)))).toBeInTheDocument()
      expect(improveApi.attempt).toHaveBeenCalledWith(12, 2, false)
      expect(document.querySelectorAll('[data-mark="wrong"]')).toHaveLength(2)

      await userEvent.click(screen.getByRole('button', { name: i.tryAgain }))
      expect(screen.getByText(i.prompt('1... f6', false))).toBeInTheDocument()
      await typeMove('e5')
      expect(await screen.findByText(i.right('e5'))).toBeInTheDocument()
      expect(improveApi.attempt).toHaveBeenCalledTimes(1)
    })

    it('knows the move from the game without the engine, and can show the answer', async () => {
      setup()
      await openExercise('Ola Hansen', 4)
      await typeMove('d3')
      expect(await screen.findByText(i.wrong('d3', per(100), per(62)))).toBeInTheDocument()
      expect(screen.getByText(i.sameAsGame)).toBeInTheDocument()
      expect(engine.evaluate).not.toHaveBeenCalled()

      await userEvent.click(screen.getByRole('button', { name: i.showAnswer }))
      expect(await screen.findByText(i.answer('4. Qxf7#', per(100)))).toBeInTheDocument()
      await waitFor(() => expect(document.querySelector('[data-square="f7"] [data-piece="wQ"]')).not.toBeNull())
      expect(improveApi.attempt).toHaveBeenCalledTimes(1)
      expect(improveApi.attempt).toHaveBeenCalledWith(11, 7, false)
    })

    it('giving up counts as not solved, once', async () => {
      setup()
      await openExercise('Ola Hansen', 4)
      await userEvent.click(screen.getByRole('button', { name: i.showAnswer }))
      expect(await screen.findByText(i.answer('4. Qxf7#', per(100)))).toBeInTheDocument()
      expect(improveApi.attempt).toHaveBeenCalledTimes(1)
      expect(improveApi.attempt).toHaveBeenCalledWith(11, 7, false)
    })

    it('a new view of the same exercise reports again; the list shows it solved', async () => {
      setup()
      await openExercise('Kari Nordmann', 1)
      await typeMove('e5')
      await screen.findByText(i.right('e5'))
      await userEvent.click(screen.getByRole('button', { name: i.back }))
      const rows = within(await list()).getAllByRole('listitem')
      expect(rows.find((r) => r.textContent?.includes('Kari Nordmann'))).toHaveTextContent(i.solved)
      await openExercise('Kari Nordmann', 1)
      await typeMove('e5')
      await screen.findByText(i.right('e5'))
      expect(improveApi.attempt).toHaveBeenCalledTimes(2)
    })

    it('says when a typed move isn’t legal', async () => {
      setup()
      await openExercise('Ola Hansen', 4)
      await typeMove('Ke3')
      expect(await screen.findByRole('alert')).toHaveTextContent(i.illegal('Ke3'))
      expect(improveApi.attempt).not.toHaveBeenCalled()
    })

    it('without an engine, only the engine’s move counts', async () => {
      vi.mocked(Engine.load).mockRejectedValue(new Error('no wasm'))
      setup()
      await openExercise('Ola Hansen', 4)
      expect(await screen.findByText(i.engineOff)).toBeInTheDocument()
      await typeMove('Nc3')
      expect(await screen.findByText(i.notBest('Nc3'))).toBeInTheDocument()
      expect(improveApi.attempt).toHaveBeenCalledWith(11, 7, false)
    })

    it('the engine is off for a position an online game being played is in: only the engine’s move counts', async () => {
      const locked = fenAfter(AFTER_E4, 'c5')
      vi.mocked(onlineApi.lockedPositions).mockResolvedValue({ version: 'v1', keys: [positionKey(locked)] })
      setup()
      await openExercise('Kari Nordmann', 1)
      await typeMove('c5')
      expect(await screen.findByText(i.engineWithheld)).toBeInTheDocument()
      expect(screen.getByText(i.notBest('c5'))).toBeInTheDocument()
      expect(engine.evaluate).not.toHaveBeenCalledWith(locked)
    })

    it('says so when the result couldn’t be saved', async () => {
      vi.mocked(improveApi.attempt).mockRejectedValue(new ApiError(404, 'gone', { code: 'improve.not_found' }))
      setup()
      await openExercise('Ola Hansen', 4)
      await typeMove('Qxf7#')
      expect(await screen.findByText(i.saveFailed)).toBeInTheDocument()
      expect(screen.getByText(i.right('Qxf7#'))).toBeInTheDocument()
    })

    it('the last exercise says so and has no Next', async () => {
      setup()
      await openExercise('Nils Berg', 10)
      await typeMove('Qxf7#')
      await screen.findByText(i.right('Qxf7#'))
      expect(screen.queryByRole('button', { name: i.next })).not.toBeInTheDocument()
      expect(screen.getByText(i.last)).toBeInTheDocument()
    })
  })

  describe('games without analysis', () => {
    const FOOLS_MATE = '1. f3 e5 2. g4 Qh4#'
    const unanalysed = [
      { gameId: 21, playedAt: '2026-11-20T18:00:00Z', opponent: ola, colour: 'WHITE' as const },
      { gameId: 22, playedAt: '2026-11-19T18:00:00Z', opponent: nils, colour: 'BLACK' as const },
    ]
    const saved = (gameId: number, evals: SavedAnalysis['evals']): SavedAnalysis => ({
      gameId,
      depth: 14,
      evals,
      white: { moves: 2, accuracy: 40 },
      black: { moves: 2, accuracy: 99 },
      analysedAt: '2026-12-01T10:00:00Z',
    })

    beforeEach(() => {
      vi.mocked(gamesApi.get).mockImplementation(async (id) => pendingGame({ id, status: 'CONFIRMED', moves: FOOLS_MATE }))
      vi.mocked(analysisApi.save).mockImplementation(async (id, _depth, evals) => saved(id, evals))
    })

    it('analyses them here one after another, saves each like the game viewer, and refreshes the exercises', async () => {
      vi.mocked(improveApi.overview)
        .mockResolvedValueOnce(overview({ mistakes: [], analysedGames: 0, unanalysed }))
        .mockResolvedValueOnce(overview({ mistakes: [], analysedGames: 1, unanalysed: unanalysed.slice(1) }))
        .mockResolvedValue(overview({ mistakes: [blunder], analysedGames: 2, unanalysed: [] }))
      setup()
      expect(await screen.findByText(i.noAnalysisTitle)).toBeInTheDocument()
      expect(screen.getByRole('heading', { name: i.unanalysedTitle(2) })).toBeInTheDocument()
      await userEvent.click(screen.getByRole('button', { name: i.analyse(2) }))

      await waitFor(() => expect(analysisApi.save).toHaveBeenCalledTimes(2))
      expect(gamesApi.get).toHaveBeenCalledWith(21)
      expect(gamesApi.get).toHaveBeenCalledWith(22)
      for (const id of [21, 22]) expect(analysisApi.save).toHaveBeenCalledWith(id, 14, expect.any(Array))
      const evals = vi.mocked(analysisApi.save).mock.calls[0][2]
      expect(evals).toHaveLength(5)
      expect(evals[4]).toEqual({ score: { mate: 0, by: 'b' }, best: null })
      // The same moves twice: the second game came from this device's memory, so 4 engine calls in all
      expect(engine.evaluate).toHaveBeenCalledTimes(4)
      expect(Engine.load).toHaveBeenCalledTimes(1)

      expect(await screen.findByText(i.analysed(2))).toBeInTheDocument()
      expect(within(await list()).getAllByRole('listitem')).toHaveLength(1)
    })

    it('can be stopped between positions', async () => {
      vi.mocked(improveApi.overview).mockResolvedValue(overview({ unanalysed }))
      let release: () => void = () => {}
      engine.evaluate.mockImplementation(
        () => new Promise<PositionEval>((resolve) => (release = () => resolve({ score: { cp: 0 }, best: null }))),
      )
      setup()
      await userEvent.click(await screen.findByRole('button', { name: i.analyse(2) }))
      expect(await screen.findByText(i.analysing(1, 2), { exact: false })).toBeInTheDocument()
      await waitFor(() => expect(screen.getByRole('progressbar', { name: i.analysing(1, 2) })).toHaveAttribute('aria-valuetext', i.positions(0, 5)))
      await userEvent.click(screen.getByRole('button', { name: i.stop }))
      expect(screen.getByRole('button', { name: i.stopping })).toHaveAttribute('aria-disabled', 'true')
      await act(async () => release())
      expect(await screen.findByText(i.stopped(0))).toBeInTheDocument()
      expect(engine.evaluate).toHaveBeenCalledTimes(1)
      expect(analysisApi.save).not.toHaveBeenCalled()
      expect(gamesApi.get).toHaveBeenCalledTimes(1)
      // Can start again
      expect(screen.getByRole('button', { name: i.analyse(2) })).toBeInTheDocument()
    })

    it('skips games it can’t analyse and says how many', async () => {
      vi.mocked(improveApi.overview).mockResolvedValue(overview({ mistakes: [], analysedGames: 3, unanalysed }))
      vi.mocked(gamesApi.get).mockImplementation(async (id) => pendingGame({ id, status: 'CONFIRMED', moves: id === 21 ? null : FOOLS_MATE }))
      setup()
      await userEvent.click(await screen.findByRole('button', { name: i.analyse(2) }))
      expect(await screen.findByText(i.analysed(1))).toBeInTheDocument()
      expect(screen.getByText(i.failed(1))).toBeInTheDocument()
      expect(analysisApi.save).toHaveBeenCalledTimes(1)
      expect(analysisApi.save).toHaveBeenCalledWith(22, 14, expect.any(Array))
    })

    it('leaves a game that goes through a position of an online game being played for later', async () => {
      const locked = positions(['f3', 'e5', 'g4', 'Qh4#'])[2].fen
      vi.mocked(onlineApi.lockedPositions).mockResolvedValue({ version: 'v1', keys: [positionKey(locked)] })
      vi.mocked(improveApi.overview).mockResolvedValue(overview({ mistakes: [], analysedGames: 0, unanalysed }))
      vi.mocked(gamesApi.get).mockImplementation(async (id) => pendingGame({ id, status: 'CONFIRMED', moves: id === 21 ? FOOLS_MATE : '1. d4 d5 2. c4' }))
      setup()
      await userEvent.click(await screen.findByRole('button', { name: i.analyse(2) }))
      expect(await screen.findByText(i.analysed(1))).toBeInTheDocument()
      expect(screen.getByText(i.withheld(1))).toBeInTheDocument()
      expect(analysisApi.save).toHaveBeenCalledTimes(1)
      expect(analysisApi.save).toHaveBeenCalledWith(22, 14, expect.any(Array))
      expect(engine.evaluate).not.toHaveBeenCalledWith(locked)
    })

    it('says so when the engine can’t start', async () => {
      vi.mocked(Engine.load).mockRejectedValue(new Error('no wasm'))
      vi.mocked(improveApi.overview).mockResolvedValue(overview({ mistakes: [], analysedGames: 0, unanalysed }))
      setup()
      await userEvent.click(await screen.findByRole('button', { name: i.analyse(2) }))
      expect(await screen.findByText(en.analysis.failed)).toBeInTheDocument()
      expect(gamesApi.get).not.toHaveBeenCalled()
    })
  })

  describe('empty states and errors', () => {
    it('no games yet', async () => {
      vi.mocked(improveApi.overview).mockResolvedValue(overview({ mistakes: [], analysedGames: 0, unanalysed: [] }))
      setup()
      expect(await screen.findByText(i.noGamesTitle)).toBeInTheDocument()
      expect(screen.getByRole('link', { name: en.games.logFirst })).toHaveAttribute('href', '/log')
      expect(screen.queryByRole('button', { name: /Analyse/ })).not.toBeInTheDocument()
    })

    it('clean play', async () => {
      vi.mocked(improveApi.overview).mockResolvedValue(overview({ mistakes: [], analysedGames: 5, unanalysed: [] }))
      setup()
      expect(await screen.findByText(i.cleanTitle)).toBeInTheDocument()
      expect(screen.getByText(i.cleanBody)).toBeInTheDocument()
    })

    it('an error with a retry', async () => {
      vi.mocked(improveApi.overview).mockRejectedValueOnce(new ApiError(500, 'boom')).mockResolvedValue(overview())
      setup()
      expect(await screen.findByRole('alert')).toHaveTextContent(en.errors.generic)
      await userEvent.click(screen.getByRole('button', { name: en.common.tryAgain }))
      expect(await list()).toBeInTheDocument()
    })
  })
})
