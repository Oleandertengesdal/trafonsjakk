import { QueryClient, QueryClientProvider } from '@tanstack/react-query'
import { fireEvent, render, screen, within } from '@testing-library/react'
import userEvent from '@testing-library/user-event'
import { MemoryRouter, Route, Routes, useLocation } from 'react-router'
import { beforeEach, describe, expect, it, vi } from 'vitest'
import { yearApi } from '../api/endpoints'
import type { PlayerYear } from '../api/types'
import { shareCard } from '../components/year/shareCard'
import { YearBanner } from '../components/year/YearBanner'
import { emptyGroup, plainYear } from '../components/year/yearFixtures'
import { en } from '../i18n/en'
import { I18nProvider } from '../i18n/I18nProvider'
import { kari, ola, player } from '../test/fixtures'
import { ToastProvider } from '../components/ui/Toast'
import { YearPage } from './YearPage'

vi.mock('../api/endpoints', () => ({ yearApi: { player: vi.fn(), group: vi.fn() } }))
vi.mock('../auth/AuthProvider', () => ({ useAuth: () => ({ me: { id: 1, username: 'kari_nordmann', realName: 'Kari Nordmann', role: 'USER' } }) }))
vi.mock('../components/year/shareCard', () => ({ shareCard: vi.fn() }))

const y = en.year
const per = player(3, 'Per Olsen')

/** A full year: every card has something to say. */
const kariYear = (over: Partial<PlayerYear> = {}): PlayerYear =>
  plainYear({
    games: 24,
    wins: 14,
    draws: 4,
    losses: 6,
    points: 16,
    ratingStart: 1500,
    ratingEnd: 1584,
    ratingPeak: 1612,
    ratingByMonth: [
      { month: '2026-03', rating: 1530 },
      { month: '2026-04', rating: 1584 },
    ],
    bestMonth: { month: '2026-03', games: 6, wins: 5, draws: 1, losses: 0, overExpected: 1.94, ratingChange: 61 },
    biggestUpset: {
      gameId: 9,
      playedAt: '2026-04-02T17:00:00Z',
      winner: kari,
      loser: ola,
      expected: 0.18,
      winnerRating: 1480,
      loserRating: 1650,
      winnerWhite: true,
      fen: 'r1bqkb1r/pppp1Qpp/2n2n2/4p3/2B1P3/8/PPPP1PPP/RNB1K1NR b KQkq - 0 4',
      lastMove: 'h5f7',
    },
    rival: { opponent: ola, games: 9, wins: 5, draws: 1, losses: 3 },
    longestWinStreak: { player: kari, length: 7, from: '2026-03-01T17:00:00Z', to: '2026-03-28T17:00:00Z' },
    busiestWeekday: { day: 2, games: 11 },
    monthsActive: 2,
    rankByGames: 1,
    awards: [{ month: '2026-03', kind: 'PLAYER_OF_MONTH' }],
    onlineGames: 3,
    underdogWins: 6,
    accuracy: { games: 4, average: 84.2, best: { gameId: 12, playedAt: '2026-04-10T17:00:00Z', opponent: ola, accuracy: 93.4, score: 1 } },
    puzzles: { attempted: 40, solved: 31, rating: 1620, rushBest: { mode: 'FIVE_MINUTES', score: 21 } },
    ...over,
  })

function Where() {
  return <p data-testid="where">{useLocation().pathname}</p>
}

function renderAt(path: string, container?: HTMLElement) {
  localStorage.setItem('tf-lang', 'en')
  return render(
    <QueryClientProvider client={new QueryClient({ defaultOptions: { queries: { retry: false } } })}>
      <I18nProvider>
        <ToastProvider>
          <MemoryRouter initialEntries={[path]}>
            <Routes>
              <Route path="/year/:year" element={<YearPage />} />
              <Route path="/year/:year/:username" element={<YearPage />} />
              <Route path="*" element={<Where />} />
            </Routes>
          </MemoryRouter>
        </ToastProvider>
      </I18nProvider>
    </QueryClientProvider>,
    container ? { container } : undefined,
  )
}

const current = () => screen.getByRole('group', { name: /^Card \d+ of \d+/ })
const story = () => screen.getByRole('region', { name: y.story })
const steps = () => screen.getAllByRole('button', { name: /^Card \d+ of/ })
const key = (k: string) => fireEvent.keyDown(story(), { key: k })

beforeEach(() => {
  vi.mocked(yearApi.player).mockReset()
  vi.mocked(yearApi.group).mockReset()
  vi.mocked(shareCard).mockReset()
})

describe("a player's year", () => {
  it('opens on a teaser and steps through the cards with buttons, keys and taps', async () => {
    vi.mocked(yearApi.player).mockResolvedValue(kariYear())
    renderAt('/year/2026/kari_nordmann')
    expect(await screen.findByText(y.hello('Kari'))).toBeInTheDocument()
    expect(yearApi.player).toHaveBeenCalledWith(2026, 'kari_nordmann')
    expect(screen.getAllByRole('link', { name: y.yourYear })[0]).toHaveAttribute('aria-current', 'page')
    expect(story()).toHaveFocus()

    await userEvent.click(screen.getByRole('button', { name: y.next }))
    expect(within(current()).getByText(y.gamesLede(24, 12))).toBeInTheDocument()
    expect(within(current()).getByText('24', { selector: '.sr-only' })).toBeInTheDocument()
    expect(within(current()).getByText(new RegExp(y.mostGamesYou))).toBeInTheDocument()

    key('ArrowRight')
    expect(within(current()).getByText('+84')).toBeInTheDocument()
    expect(within(current()).getByText(y.ratingFromTo(1500, 1584))).toBeInTheDocument()
    expect(within(current()).getByText(y.ratingPeak(1612))).toBeInTheDocument()

    key('ArrowLeft')
    expect(within(current()).getByText(y.gamesLede(24, 12))).toBeInTheDocument()

    // A tap on the left side goes back, anywhere else forward
    const card = current()
    card.getBoundingClientRect = () => ({ left: 0, width: 300, top: 0, height: 500, right: 300, bottom: 500, x: 0, y: 0, toJSON: () => null })
    fireEvent.pointerDown(card, { clientX: 250, clientY: 200 })
    fireEvent.pointerUp(card, { clientX: 250, clientY: 200 })
    expect(current()).toHaveAccessibleName(/^Card 3 of/)
    fireEvent.pointerDown(current(), { clientX: 30, clientY: 200 })
    fireEvent.pointerUp(current(), { clientX: 30, clientY: 200 })
    expect(current()).toHaveAccessibleName(/^Card 2 of/)

    key('End')
    expect(current()).toHaveAccessibleName(/In short/)
    expect(screen.getByRole('button', { name: y.next })).toBeDisabled()
    key('Home')
    expect(screen.getByRole('button', { name: y.previous })).toBeDisabled()
  })

  it('takes over the screen: a modal dialog over the app, which is inert behind it until the story closes', async () => {
    vi.mocked(yearApi.player).mockResolvedValue(kariYear())
    const root = document.body.appendChild(document.createElement('div'))
    root.id = 'root'
    const { unmount } = renderAt('/year/2026/kari_nordmann', root)
    await screen.findByText(y.hello('Kari'))
    const dialog = screen.getByRole('dialog', { name: y.story })
    expect(dialog).toHaveAttribute('aria-modal', 'true')
    expect(root).not.toContainElement(dialog)
    expect(root).toHaveAttribute('inert')
    unmount()
    expect(root).not.toHaveAttribute('inert')
    root.remove()
  })

  it('Space on a focused button presses it instead of turning the card', async () => {
    vi.mocked(yearApi.player).mockResolvedValue(kariYear())
    renderAt('/year/2026/kari_nordmann')
    await screen.findByText(y.hello('Kari'))
    key('ArrowRight')
    const before = current().getAttribute('aria-label')
    fireEvent.keyDown(screen.getByRole('button', { name: y.previous }), { key: ' ' })
    expect(current()).toHaveAttribute('aria-label', before)
    key(' ')
    expect(current()).not.toHaveAttribute('aria-label', before)
  })

  it('announces each card with its number and what it says', async () => {
    vi.mocked(yearApi.player).mockResolvedValue(kariYear())
    renderAt('/year/2026/kari_nordmann')
    await screen.findByText(y.hello('Kari'))
    key('ArrowRight')
    const live = screen.getByRole('dialog').querySelector('[aria-live="polite"]')!
    expect(live).toHaveTextContent(`Card 2 of ${steps().length}: 24 ${y.gamesLede(24, 12)}`)
    expect(steps()[1]).toHaveAttribute('aria-current', 'step')
  })

  it('has a card for each highlight, a personality and a summary', async () => {
    vi.mocked(yearApi.player).mockResolvedValue(kariYear())
    renderAt('/year/2026/kari_nordmann')
    await screen.findByText(y.hello('Kari'))
    // intro, games, rating, month, upset, rival, streak, accuracy, puzzles, awards, personality, summary
    expect(steps()).toHaveLength(12)

    await userEvent.click(steps()[4])
    expect(within(current()).getByText('18%')).toBeInTheDocument()
    expect(within(current()).getByText(y.upsetYou('Ola Hansen', 1650))).toBeInTheDocument()
    expect(within(current()).getByRole('img', { name: y.finalPosition('Kari Nordmann', 'Ola Hansen') })).toBeInTheDocument()
    expect(within(current()).getByRole('link', { name: y.seeGame })).toHaveAttribute('href', '/games/9')

    await userEvent.click(steps()[5])
    expect(within(current()).getByText('Ola Hansen')).toBeInTheDocument()
    expect(within(current()).getByText(y.rivalNote(5, 1, 3))).toBeInTheDocument()

    await userEvent.click(steps()[7])
    expect(within(current()).getByText('93.4', { selector: '.sr-only' })).toBeInTheDocument()
    expect(within(current()).getByText(y.accuracyAverage('84.2', 4))).toBeInTheDocument()

    await userEvent.click(steps()[8])
    expect(within(current()).getByText(y.puzzlesLede(40))).toBeInTheDocument()
    expect(within(current()).getByText(`${y.puzzleRating(1620)} ${y.rushBest(21, '5 minutes')}`)).toBeInTheDocument()

    // 6 of 14 wins as the underdog: a giant slayer
    await userEvent.click(steps()[10])
    expect(within(current()).getByText(y.personalities.giantSlayer.name)).toBeInTheDocument()
    expect(within(current()).getByText(y.why.giantSlayer(6, 14))).toBeInTheDocument()

    await userEvent.click(steps()[11])
    const summary = current()
    expect(within(summary).getByText(y.personalities.giantSlayer.name)).toBeInTheDocument()
    expect(within(summary).getByText(y.sRecord).nextSibling).toHaveTextContent('14–4–6')
    expect(within(summary).getByText(y.sRival).nextSibling).toHaveTextContent('Ola')
  })

  it('keeps a two-game year short and never shows an empty card', async () => {
    vi.mocked(yearApi.player).mockResolvedValue(
      plainYear({ games: 2, wins: 1, draws: 0, losses: 1, ratingByMonth: [{ month: '2026-09', rating: 1510 }], monthsActive: 1, rankByGames: 5 }),
    )
    renderAt('/year/2026/kari_nordmann')
    await screen.findByText(y.hello('Kari'))
    // intro, games, rating, summary
    expect(steps()).toHaveLength(4)
    key('End')
    expect(within(current()).queryByText(y.sRival)).not.toBeInTheDocument()
    expect(within(current()).getByText(y.sGames).nextSibling).toHaveTextContent('2')
  })

  it("talks about someone else's year in the third person and closes to their profile", async () => {
    vi.mocked(yearApi.player).mockResolvedValue(kariYear({ player: ola }))
    renderAt('/year/2026/ola_hansen')
    expect(await screen.findByText(y.introLedePlayer('Ola'))).toBeInTheDocument()
    expect(screen.getAllByRole('link', { name: y.yourYear })[0]).not.toHaveAttribute('aria-current')
    key('Escape')
    expect(screen.getByTestId('where')).toHaveTextContent('/players/ola_hansen')
  })

  it('says so when there are no games that year', async () => {
    vi.mocked(yearApi.player).mockResolvedValue(plainYear({ games: 0, wins: 0, draws: 0, losses: 0, ratingStart: null, ratingEnd: null }))
    renderAt('/year/2026/kari_nordmann')
    expect(await screen.findByText(y.emptyYou(2026))).toBeInTheDocument()
    expect(steps()).toHaveLength(1)
  })

  it('shares the current card as an image, and asks for it on the last card', async () => {
    vi.mocked(yearApi.player).mockResolvedValue(kariYear())
    vi.mocked(shareCard).mockResolvedValue('downloaded')
    renderAt('/year/2026/kari_nordmann')
    await screen.findByText(y.hello('Kari'))
    key('ArrowRight')
    await userEvent.click(screen.getAllByRole('button', { name: y.share })[0]) // one for phones, one for wider screens; CSS shows one
    expect(shareCard).toHaveBeenCalledWith(expect.any(HTMLElement), 'trafonsjakk-2026-kari_nordmann-2.png', expect.stringContaining('24'))
    expect(await screen.findByText(y.downloaded)).toBeInTheDocument()

    expect(screen.queryByRole('button', { name: y.shareYear })).not.toBeInTheDocument()
    key('End')
    await userEvent.click(screen.getByRole('button', { name: y.shareYear }))
    expect(shareCard).toHaveBeenLastCalledWith(expect.any(HTMLElement), 'trafonsjakk-2026-kari_nordmann-12.png', expect.stringContaining(y.summary))
  })

  it('tells you when the image fails', async () => {
    vi.mocked(yearApi.player).mockResolvedValue(kariYear())
    vi.mocked(shareCard).mockRejectedValue(new Error('canvas'))
    renderAt('/year/2026/kari_nordmann')
    await screen.findByText(y.hello('Kari'))
    await userEvent.click(screen.getAllByRole('button', { name: y.share })[0])
    expect(await screen.findByText(y.shareFailed)).toBeInTheDocument()
  })

  it('rejects years that are out of range without asking the server', async () => {
    renderAt('/year/1999/kari_nordmann')
    expect(await screen.findByRole('alert')).toBeInTheDocument()
    expect(yearApi.player).not.toHaveBeenCalled()
  })
})

describe("the group's year", () => {
  it('walks through the highlights of the year', async () => {
    vi.mocked(yearApi.group).mockResolvedValue(
      emptyGroup({
        games: 80,
        players: 6,
        whiteWins: 40,
        draws: 10,
        blackWins: 30,
        gamesWithMoves: 12,
        plies: 1200,
        onlineGames: 9,
        kudos: 33,
        comments: 21,
        busiestMonth: { month: '2026-10', games: 14 },
        busiestWeekday: { day: 2, games: 30 },
        gameOfTheYear: { game: { id: 5, white: kari, black: ola, result: 'BLACK_WIN', playedAt: '2026-10-01T18:00:00Z' }, kudos: 6, comments: 9 },
        giantKiller: { gameId: 7, playedAt: '2026-05-01T18:00:00Z', winner: per, loser: kari, expected: 0.09, winnerRating: 1290, loserRating: 1700, winnerWhite: false, fen: null, lastMove: null },
        awardLeaders: [
          { player: ola, playerOfMonth: 3, mostActive: 1 },
          { player: kari, playerOfMonth: 2, mostActive: 0 },
        ],
        mostGames: [
          { player: kari, games: 30 },
          { player: ola, games: 28 },
        ],
        climbers: [{ player: per, change: 140, start: 1300, end: 1440 }],
        longestWinStreak: { player: kari, length: 7, from: '2026-03-01T17:00:00Z', to: '2026-03-28T17:00:00Z' },
        topRivalry: { a: kari, b: ola, games: 14, aWins: 7, draws: 2, bWins: 5 },
        topOpening: { name: 'Italian Game', games: 11, scorePct: 0.6 },
      }),
    )
    renderAt('/year/2026')
    expect(await screen.findByText(y.groupIntroLede(80, 6))).toBeInTheDocument()
    expect(within(current()).getByText(y.introSoFar)).toBeInTheDocument()
    expect(screen.getAllByRole('link', { name: y.groupYear })[0]).toHaveAttribute('aria-current', 'page')
    // intro, totals, most games, climbers, giant killer, game of the year, rivalry, opening, awards, streak, summary
    expect(steps()).toHaveLength(11)

    await userEvent.click(steps()[1])
    expect(within(current()).getByText(y.movesRecorded('600'))).toBeInTheDocument()
    expect(within(current()).getByText(y.drawShare('13%'))).toBeInTheDocument()
    expect(within(current()).getByText(y.onlineGames(9))).toBeInTheDocument()

    await userEvent.click(steps()[4])
    expect(within(current()).getByText('9%')).toBeInTheDocument()
    expect(within(current()).getByText(y.giantKillerBody('Per Olsen', 'Kari Nordmann', 1290, 1700))).toBeInTheDocument()

    await userEvent.click(steps()[7])
    expect(within(current()).getByText('Italian Game')).toBeInTheDocument()

    await userEvent.click(steps()[8])
    expect(within(current()).getByText(y.awardLeaderBody('Ola Hansen', 3))).toBeInTheDocument()

    key('End')
    expect(within(current()).getByText(y.sRivalry).nextSibling).toHaveTextContent('Kari–Ola')
    expect(screen.getByRole('button', { name: y.shareGroupYear })).toBeInTheDocument()
  })

  it('has one card for a year without games', async () => {
    vi.mocked(yearApi.group).mockResolvedValue(emptyGroup())
    renderAt('/year/2026')
    expect(await screen.findByText(y.groupEmpty(2026))).toBeInTheDocument()
    expect(steps()).toHaveLength(1)
  })
})

describe('YearBanner', () => {
  const wrap = (now: Date) => {
    localStorage.setItem('tf-lang', 'en')
    return render(
      <I18nProvider>
        <MemoryRouter>
          <YearBanner now={now} />
        </MemoryRouter>
      </I18nProvider>,
    )
  }

  it('invites you to your year in December', () => {
    wrap(new Date(2026, 11, 3))
    expect(screen.getByRole('heading', { name: y.bannerTitle(2026) })).toBeInTheDocument()
    expect(screen.getByRole('link', { name: y.bannerOpen })).toHaveAttribute('href', '/year/2026/kari_nordmann')
    expect(screen.getByRole('link', { name: y.seeGroup })).toHaveAttribute('href', '/year/2026')
  })

  it('stays away the rest of the year', () => {
    const { container } = wrap(new Date(2026, 9, 3))
    expect(container).toBeEmptyDOMElement()
  })
})
