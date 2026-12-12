import { QueryClient, QueryClientProvider } from '@tanstack/react-query'
import { render, screen } from '@testing-library/react'
import { MemoryRouter } from 'react-router'
import { beforeEach, describe, expect, it, vi } from 'vitest'
import { gamesApi, leaderboardApi, liveApi, onlineApi } from '../api/endpoints'
import type { LiveGame, WatchGame } from '../api/types'
import { Engine } from '../chess/engine'
import { en } from '../i18n/en'
import { I18nProvider } from '../i18n/I18nProvider'
import { kari, ola, player } from '../test/fixtures'
import { TvPage } from './TvPage'

vi.mock('../api/endpoints', () => ({
  liveApi: { running: vi.fn() },
  leaderboardApi: { get: vi.fn() },
  gamesApi: { list: vi.fn() },
  onlineApi: { watch: vi.fn() },
}))
vi.mock('../hooks/useWakeLock', () => ({ useWakeLock: vi.fn() }))
vi.mock('../components/chess/LiveBoard', () => ({ default: ({ id }: { id: string }) => <div data-testid={id} /> }))
vi.mock('../chess/engine', () => ({ Engine: { load: vi.fn() }, DEPTH: 14, ENGINE_NAME: 'Stockfish', LIVE_DEPTH: 18 }))

const per = player(3, 'Per Pettersen')
const pia = player(4, 'Pia Lund')

const online: WatchGame = {
  id: 9,
  white: kari,
  black: ola,
  rated: true,
  timeControl: { kind: 'LIVE', initialSeconds: 300, incrementSeconds: 3, daysPerMove: 0, label: '5+3' },
  plies: 2,
  lastMove: 'e7e5',
  fen: 'rnbqkbnr/pppp1ppp/8/4p3/4P3/8/PPPP1PPP/RNBQKBNR w KQkq e6 0 2',
  turn: 'WHITE',
  clock: { whiteMs: 280_000, blackMs: 290_000, running: true, toMove: 'WHITE', serverTime: new Date().toISOString(), firstMoveBy: null, deadline: null },
  myColour: null,
  startedAt: new Date().toISOString(),
  lastMoveAt: new Date().toISOString(),
  tournament: null,
}

const otb: LiveGame = {
  id: 5,
  white: per,
  black: pia,
  status: 'LIVE',
  moves: '1. d4',
  startedAt: new Date().toISOString(),
  updatedAt: new Date().toISOString(),
  version: 1,
  gameId: null,
  canRecord: false,
}

function renderTv() {
  localStorage.setItem('tf-lang', 'en')
  render(
    <QueryClientProvider client={new QueryClient({ defaultOptions: { queries: { retry: false } } })}>
      <I18nProvider>
        <MemoryRouter>
          <TvPage />
        </MemoryRouter>
      </I18nProvider>
    </QueryClientProvider>,
  )
}

describe('TvPage', () => {
  beforeEach(() => {
    vi.resetAllMocks()
    vi.mocked(leaderboardApi.get).mockResolvedValue([])
    vi.mocked(gamesApi.list).mockResolvedValue({ content: [], page: 0, size: 6, totalElements: 0, totalPages: 0 })
  })

  it('shows the online clock games after the games at the club, with both clocks', async () => {
    vi.mocked(liveApi.running).mockResolvedValue([otb])
    vi.mocked(onlineApi.watch).mockResolvedValue({ version: 'v', live: [online], daily: [] })
    renderTv()
    expect(await screen.findByRole('img', { name: en.watch.board(kari.realName, ola.realName) })).toBeInTheDocument()
    expect(await screen.findByTestId('tv-5')).toBeInTheDocument()
    expect(screen.getByRole('timer', { name: en.play.clockOf(kari.realName) })).toHaveTextContent(/^4:(40|39|38)$/)
    expect(screen.getByRole('timer', { name: en.play.clockOf(ola.realName) })).toHaveTextContent('4:50')
    expect(screen.getByText(`${en.tv.online('Blitz 5+3')}, ${en.tv.toMove(en.common.white).toLowerCase()}`)).toBeInTheDocument()
    expect(screen.queryByText(en.tv.noLive)).not.toBeInTheDocument()
    expect(Engine.load).not.toHaveBeenCalled()
  })

  it('says nothing is being played when there is nothing, at the club or online', async () => {
    vi.mocked(liveApi.running).mockResolvedValue([])
    vi.mocked(onlineApi.watch).mockResolvedValue({ version: 'v', live: [], daily: [] })
    renderTv()
    expect(await screen.findByText(en.tv.noLive)).toBeInTheDocument()
  })
})
