// Fair play on the page of an online game: while it's being played, nobody gets an engine, an evaluation,
// the review or a way into the game's analysis, whether they play it or watch it. Only once it's over.
import { QueryClient, QueryClientProvider } from '@tanstack/react-query'
import { render, screen, waitFor } from '@testing-library/react'
import userEvent from '@testing-library/user-event'
import { MemoryRouter, Route, Routes } from 'react-router'
import { beforeEach, describe, expect, it, vi } from 'vitest'
import { onlineApi } from '../api/endpoints'
import type { OnlineGame } from '../api/types'
import { Engine } from '../chess/engine'
import { useStockfish } from '../chess/useStockfish'
import { ToastProvider } from '../components/ui/Toast'
import { en } from '../i18n/en'
import { I18nProvider } from '../i18n/I18nProvider'
import { kari, ola } from '../test/fixtures'
import { OnlineGamePage } from './OnlineGamePage'

vi.mock('../api/endpoints', () => ({
  onlineApi: { get: vi.fn(), move: vi.fn(), chat: vi.fn() },
  gamesApi: { get: vi.fn() },
}))
vi.mock('../chess/engine', () => ({ Engine: { load: vi.fn() }, DEPTH: 14, ENGINE_NAME: 'Stockfish', LIVE_DEPTH: 18 }))
vi.mock('../chess/useStockfish', () => ({ useStockfish: vi.fn(), useAnalysisMode: vi.fn(() => [false, vi.fn()]), ARROW_DEPTH: 12 }))
// The review: stands in for the real one (which has the engine), so the test sees when it would show
vi.mock('../components/chess/GameViewer', () => ({ default: (props: { gameId?: number }) => <div data-testid="viewer" data-game-id={props.gameId ?? ''} /> }))
vi.mock('../components/chess/GameComments', () => ({ GameComments: () => null }))
vi.mock('../components/chess/KudosButton', () => ({ KudosButton: () => null }))
vi.mock('../lib/sounds', () => ({ playMove: vi.fn(), playLowTime: vi.fn(), unlockSound: vi.fn(), soundOn: vi.fn(() => false), setSoundOn: vi.fn() }))

const p = en.play
const FEN = 'rnbqkbnr/pppp1ppp/8/4p3/4P3/8/PPPP1PPP/RNBQKBNR w KQkq - 0 2'

const game = (kind: 'LIVE' | 'DAILY', over: Partial<OnlineGame> = {}): OnlineGame => ({
  id: 9,
  white: kari,
  black: ola,
  rated: true,
  timeControl:
    kind === 'LIVE'
      ? { kind, initialSeconds: 300, incrementSeconds: 3, daysPerMove: 0, label: '5+3' }
      : { kind, initialSeconds: 0, incrementSeconds: 0, daysPerMove: 3, label: '3d' },
  status: 'ACTIVE',
  result: null,
  endReason: null,
  moves: '1. e4 e5',
  plies: 2,
  lastMove: 'e7e5',
  fen: FEN,
  turn: 'WHITE',
  clock: {
    whiteMs: 300_000,
    blackMs: 300_000,
    running: true,
    toMove: 'WHITE',
    serverTime: new Date().toISOString(),
    firstMoveBy: null,
    deadline: kind === 'DAILY' ? new Date(Date.now() + 86_400_000).toISOString() : null,
  },
  drawOfferBy: null,
  myColour: null,
  canAbort: false,
  gameId: null,
  ratingChange: null,
  stakes: null,
  chat: [],
  startedAt: new Date().toISOString(),
  endedAt: null,
  version: 3,
  tournament: null,
  ...over,
})

function renderPage() {
  localStorage.setItem('tf-lang', 'en')
  const client = new QueryClient({ defaultOptions: { queries: { retry: false } } })
  return render(
    <QueryClientProvider client={client}>
      <I18nProvider>
        <ToastProvider>
          <MemoryRouter initialEntries={['/play/9']}>
            <Routes>
              <Route path="/play/:id" element={<OnlineGamePage />} />
            </Routes>
          </MemoryRouter>
        </ToastProvider>
      </I18nProvider>
    </QueryClientProvider>,
  )
}

/** Nothing that analyses: no engine started, no review, no "Analyse", no link to a game page or its analysis. */
function expectNoAnalysis() {
  expect(screen.queryByTestId('viewer')).not.toBeInTheDocument()
  expect(screen.queryByText(en.engine.toggle)).not.toBeInTheDocument()
  expect(screen.queryByText(p.review)).not.toBeInTheDocument()
  expect(screen.queryByRole('link', { name: p.openGame })).not.toBeInTheDocument()
  for (const link of screen.queryAllByRole('link')) expect(link.getAttribute('href')).not.toMatch(/^\/games\//)
  expect(Engine.load).not.toHaveBeenCalled()
  expect(useStockfish).not.toHaveBeenCalled()
}

describe('fair play on an online game being played', () => {
  beforeEach(() => {
    vi.resetAllMocks()
    vi.spyOn(Element.prototype, 'getBoundingClientRect').mockReturnValue({
      x: 0, y: 0, top: 0, left: 0, bottom: 40, right: 40, width: 40, height: 40, toJSON: () => ({}),
    } as DOMRect)
  })

  it.each([
    ['a clock game', 'LIVE', null],
    ['a clock game', 'LIVE', 'WHITE'],
    ['a daily game', 'DAILY', null],
    ['a daily game', 'DAILY', 'WHITE'],
  ] as const)('%s: no engine, no review, no analysis, for %s', async (_, kind, myColour) => {
    vi.mocked(onlineApi.get).mockResolvedValue(game(kind, { myColour }))
    renderPage()
    await screen.findByText(myColour ? p.yourMove : p.spectating)
    expectNoAnalysis()
  })

  it('lets a spectator explore a daily game on a board with no engine, and no more than the rules', async () => {
    vi.mocked(onlineApi.get).mockResolvedValue(game('DAILY'))
    renderPage()
    await userEvent.click(await screen.findByRole('button', { name: p.explore }))
    expect(screen.getByText(p.exploreHint)).toBeInTheDocument()
    expectNoAnalysis()
    expect(onlineApi.move).not.toHaveBeenCalled()
  })

  it('never shows a spectator the players’ chat', async () => {
    vi.mocked(onlineApi.get).mockResolvedValue(game('LIVE'))
    renderPage()
    await screen.findByText(p.spectating)
    expect(screen.queryByRole('heading', { name: p.chat })).not.toBeInTheDocument()
    expect(screen.queryByLabelText(p.chatLabel)).not.toBeInTheDocument()
  })

  it('opens the review only once the game is over', async () => {
    vi.mocked(onlineApi.get).mockResolvedValue(
      game('LIVE', { status: 'FINISHED', result: 'WHITE_WIN', endReason: 'RESIGNATION', gameId: 77, endedAt: new Date().toISOString() }),
    )
    renderPage()
    await waitFor(() => expect(screen.getByTestId('viewer')).toHaveAttribute('data-game-id', '77'))
    expect(screen.getByRole('link', { name: p.openGame })).toHaveAttribute('href', '/games/77')
  })
})
