import { QueryClient, QueryClientProvider } from '@tanstack/react-query'
import { render, screen, within } from '@testing-library/react'
import { MemoryRouter } from 'react-router'
import { afterEach, describe, expect, it, vi } from 'vitest'
import { gamesApi, leaderboardApi, liveApi, onlineApi, tournamentsApi, usersApi } from '../api/endpoints'
import type { Stats } from '../api/types'
import { en } from '../i18n/en'
import { I18nProvider } from '../i18n/I18nProvider'
import { kari } from '../test/fixtures'
import { HomePage } from './HomePage'

vi.mock('../api/endpoints', () => ({
  gamesApi: { pending: vi.fn(), list: vi.fn() },
  leaderboardApi: { get: vi.fn() },
  liveApi: { running: vi.fn() },
  onlineApi: { lobby: vi.fn() },
  tournamentsApi: { myMatches: vi.fn(), list: vi.fn() },
  usersApi: { stats: vi.fn() },
}))
vi.mock('../auth/AuthProvider', () => ({ useAuth: () => ({ me: { ...kari, username: 'kari' } }) }))
// Cards with their own data, tested elsewhere
vi.mock('../components/year/YearBanner', () => ({ YearBanner: () => null }))
vi.mock('../components/awards/MonthlyAwardCard', () => ({ MonthlyAwardCard: () => null }))
vi.mock('../components/puzzle/DailyPuzzleCard', () => ({ DailyPuzzleCard: () => null }))

const h = en.home

function stats(overrides: Partial<Stats> = {}): Stats {
  const tally = { games: 0, wins: 0, draws: 0, losses: 0, scorePct: 0 }
  return {
    player: { ...kari, rating: 1478, rd: 80, provisional: false, role: 'PLAYER', rank: 2, memberSince: '2026-01-01', ratedGames: 16, peakRating: 1604, online: { rating: 1500, rd: 350, provisional: true, games: 0, peak: 1500, rank: null } },
    totals: { games: 16, wins: 7, draws: 2, losses: 7, scorePct: 50, winRate: 0.4375 },
    white: tally,
    black: tally,
    favoriteColor: null,
    streaks: { longestWin: 3, longestLoss: 2, longestUnbeaten: 4, current: { type: 'WIN', length: 3 } },
    ratingHistory: [],
    onlineRatingHistory: [],
    onlineStartRating: null,
    peakRating: 1604,
    lowestRating: 1338,
    headToHead: [],
    nemesis: null,
    favoriteVictim: null,
    bestWin: null,
    favoriteOpening: null,
    recentForm: ['W', 'L', 'W'],
    activity: [],
    tournamentWins: 0,
    ...overrides,
  } as Stats
}

function renderHome(s: Stats) {
  vi.mocked(usersApi.stats).mockResolvedValue(s)
  vi.mocked(gamesApi.pending).mockResolvedValue([])
  vi.mocked(gamesApi.list).mockResolvedValue({ content: [], totalElements: 0, totalPages: 0, number: 0, size: 8 } as never)
  vi.mocked(leaderboardApi.get).mockResolvedValue([])
  vi.mocked(liveApi.running).mockResolvedValue([])
  vi.mocked(onlineApi.lobby).mockResolvedValue({ myTurn: [], challengesToMe: [], myChallenges: [], openChallenges: [], myGames: [], playing: [], recent: [] } as never)
  vi.mocked(tournamentsApi.myMatches).mockResolvedValue([])
  vi.mocked(tournamentsApi.list).mockResolvedValue([])
  localStorage.setItem('tf-lang', 'en')
  render(
    <QueryClientProvider client={new QueryClient({ defaultOptions: { queries: { retry: false } } })}>
      <I18nProvider>
        <MemoryRouter>
          <HomePage />
        </MemoryRouter>
      </I18nProvider>
    </QueryClientProvider>,
  )
}

describe('HomePage', () => {
  afterEach(() => vi.useRealTimers())

  it('greets you for the time of day', async () => {
    vi.useFakeTimers({ toFake: ['Date'] })
    vi.setSystemTime(new Date(2026, 11, 8, 19, 30))
    renderHome(stats())
    expect(await screen.findByRole('heading', { level: 1, name: h.greeting.evening('Kari') })).toBeInTheDocument()
  })

  it('shows your numbers on the facade: games, win rate, peak and the run you are on', async () => {
    renderHome(stats())
    const list = await screen.findByLabelText(h.numbers)
    expect(within(list).getByText(h.tileGames).nextSibling).toHaveTextContent('16')
    expect(within(list).getByText(h.tileWinRate).nextSibling).toHaveTextContent('44%')
    expect(within(list).getByText(h.tilePeak).nextSibling).toHaveTextContent('1604')
    expect(within(list).getByText(h.tileNow).nextSibling).toHaveTextContent(h.streak('WIN', 3))
  })

  it('leaves the numbers out until you have played', async () => {
    renderHome(stats({ totals: { games: 0, wins: 0, draws: 0, losses: 0, scorePct: 0, winRate: 0 } }))
    expect(await screen.findByText(h.yourRating)).toBeInTheDocument()
    expect(screen.queryByLabelText(h.numbers)).not.toBeInTheDocument()
  })
})
