import { QueryClient, QueryClientProvider } from '@tanstack/react-query'
import { render, screen, waitFor, within } from '@testing-library/react'
import userEvent from '@testing-library/user-event'
import type { ReactNode } from 'react'
import { MemoryRouter, Route, Routes } from 'react-router'
import { beforeEach, describe, expect, it, vi } from 'vitest'
import { tournamentsApi, usersApi } from '../api/endpoints'
import type { Match, MatchOnline, TournamentDetail, TournamentSummary } from '../api/types'
import { ToastProvider } from '../components/ui/Toast'
import { en } from '../i18n/en'
import { I18nProvider } from '../i18n/I18nProvider'
import { kari, matchDefaults, ola, player, tournamentSummary } from '../test/fixtures'
import { TournamentDetailPage } from './TournamentDetailPage'
import { TournamentNewPage } from './TournamentNewPage'
import { TournamentsPage } from './TournamentsPage'

vi.mock('../api/endpoints', () => ({
  tournamentsApi: { list: vi.fn(), get: vi.fn(), create: vi.fn(), action: vi.fn() },
  usersApi: { list: vi.fn() },
}))
vi.mock('../api/queryClient', () => ({ invalidateResults: vi.fn(async () => {}) }))
vi.mock('../auth/AuthProvider', () => ({ useAuth: () => ({ me: { id: 1, username: 'kari', realName: 'Kari Nordmann', role: 'MEMBER' } }) }))

const tn = en.tournamentNew
const td = en.tournamentDetail
const per = player(3, 'Per Olsen')
const liv = player(4, 'Liv Berg')
const START = 'rnbqkbnr/pppppppp/8/8/8/8/PPPPPPPP/RNBQKBNR w KQkq - 0 1'
const LIVE = { kind: 'LIVE' as const, initialSeconds: 600, incrementSeconds: 5, daysPerMove: 0, label: '10+5' }

function at(path: string, route: string, page: ReactNode) {
  localStorage.setItem('tf-lang', 'en')
  return render(
    <QueryClientProvider client={new QueryClient({ defaultOptions: { queries: { retry: false } } })}>
      <I18nProvider>
        <ToastProvider>
          <MemoryRouter initialEntries={[path]}>
            <Routes>
              <Route path={route} element={page} />
              <Route path="/tournaments/:id" element={<p>tournament page</p>} />
            </Routes>
          </MemoryRouter>
        </ToastProvider>
      </I18nProvider>
    </QueryClientProvider>,
  )
}

function online(id: number, white: typeof kari, black: typeof kari, over: Partial<MatchOnline> = {}): MatchOnline {
  return {
    id,
    status: 'ACTIVE',
    result: null,
    endReason: null,
    white,
    black,
    fen: START,
    lastMove: null,
    turn: 'WHITE',
    plies: 0,
    clock: { whiteMs: 600_000, blackMs: 600_000, running: true, toMove: 'WHITE', serverTime: new Date().toISOString(), firstMoveBy: null, deadline: null },
    number: 1,
    armageddon: false,
    startedAt: '2026-12-11T18:00:00Z',
    endedAt: null,
    ...over,
  }
}

function match(id: number, round: number, white: typeof kari, black: typeof kari, over: Partial<Match> = {}): Match {
  return { id, round, board: id, white, black, status: 'READY', result: null, winner: null, ...matchDefaults, ...over }
}

function detail(summary: Partial<TournamentSummary>, over: Partial<TournamentDetail> = {}): TournamentDetail {
  return {
    summary: tournamentSummary({ mode: 'ONLINE', timeControl: LIVE, rated: true, autoAdvance: true, onlineRound: 1, swissRounds: 2, ...summary }),
    participants: [kari, ola, per, liv].map((p, i) => ({ player: p, seed: i + 1, withdrawn: false })),
    rounds: [],
    standings: [],
    currentRound: 1,
    totalRounds: 2,
    completedMatches: 0,
    totalMatches: 2,
    canManage: false,
    canJoin: false,
    joined: true,
    canStartNextRound: false,
    nextRound: null,
    canWithdraw: true,
    ...over,
  }
}

beforeEach(() => {
  vi.resetAllMocks()
})

describe('a new online tournament', () => {
  beforeEach(() => {
    vi.mocked(usersApi.list).mockResolvedValue([])
  })

  it('asks for the clock, rating and how rounds start, and sends them', async () => {
    vi.mocked(tournamentsApi.create).mockResolvedValue(detail({ id: 9 }))
    at('/tournaments/new', '/tournaments/new', <TournamentNewPage />)
    expect(screen.queryByText(en.play.timeControl)).not.toBeInTheDocument()
    await userEvent.type(screen.getByLabelText(tn.name), 'Julecupen')
    await userEvent.click(screen.getByRole('radio', { name: new RegExp(tn.modes.ONLINE) }))
    // The same picker as a challenge
    expect(screen.getByText(en.play.timeControl)).toBeInTheDocument()
    expect(screen.getByRole('radio', { name: '10+5' })).toBeChecked()
    expect(screen.getByLabelText(new RegExp(tn.startsAt))).toBeInTheDocument()
    await userEvent.click(screen.getByRole('radio', { name: en.play.kinds.DAILY }))
    expect(screen.queryByLabelText(new RegExp(tn.startsAt))).not.toBeInTheDocument()
    await userEvent.click(screen.getByRole('radio', { name: en.play.days(7) }))
    await userEvent.click(screen.getByRole('radio', { name: new RegExp(en.play.ratedOptions.casual) }))
    await userEvent.click(screen.getByRole('checkbox', { name: new RegExp(tn.autoAdvance) }))
    await userEvent.click(screen.getByRole('button', { name: tn.submit }))
    await waitFor(() => expect(tournamentsApi.create).toHaveBeenCalled())
    expect(vi.mocked(tournamentsApi.create).mock.calls[0][0]).toMatchObject({
      name: 'Julecupen',
      mode: 'ONLINE',
      kind: 'DAILY',
      daysPerMove: 7,
      rated: false,
      autoAdvance: false,
      startsAt: null,
      autoStart: false,
    })
  })

  it('takes a start time for a clock tournament, and refuses one that has passed', async () => {
    vi.mocked(tournamentsApi.create).mockResolvedValue(detail({ id: 9 }))
    at('/tournaments/new', '/tournaments/new', <TournamentNewPage />)
    await userEvent.type(screen.getByLabelText(tn.name), 'Julecupen')
    await userEvent.click(screen.getByRole('radio', { name: new RegExp(tn.modes.ONLINE) }))
    const when = screen.getByLabelText(new RegExp(tn.startsAt))
    await userEvent.type(when, '2020-01-01T19:00')
    await userEvent.click(screen.getByRole('button', { name: tn.submit }))
    expect(await screen.findByText(tn.startInPast)).toBeInTheDocument()
    expect(when).toHaveAttribute('aria-invalid', 'true')
    expect(tournamentsApi.create).not.toHaveBeenCalled()

    await userEvent.clear(when)
    await userEvent.type(when, '2030-12-19T19:00')
    await userEvent.click(screen.getByRole('checkbox', { name: new RegExp(tn.autoStart) }))
    await userEvent.click(screen.getByRole('button', { name: tn.submit }))
    await waitFor(() => expect(tournamentsApi.create).toHaveBeenCalled())
    const sent = vi.mocked(tournamentsApi.create).mock.calls[0][0]
    expect(sent).toMatchObject({ mode: 'ONLINE', kind: 'LIVE', initialSeconds: 600, incrementSeconds: 5, autoStart: true })
    expect(sent.startsAt).toBe(new Date('2030-12-19T19:00').toISOString())
  })
})

describe('the tournament list', () => {
  it('marks online tournaments with their clock', async () => {
    vi.mocked(tournamentsApi.list).mockResolvedValue([
      tournamentSummary({ id: 1, name: 'Blitz', mode: 'ONLINE', timeControl: LIVE, status: 'REGISTRATION', startsAt: '2030-12-19T18:00:00Z' }),
      tournamentSummary({ id: 2, name: 'Vinterserien', mode: 'ONLINE', timeControl: { kind: 'DAILY', initialSeconds: 0, incrementSeconds: 0, daysPerMove: 3, label: '3d' } }),
      tournamentSummary({ id: 3, name: 'Klubbmesterskapet' }),
    ])
    at('/tournaments', '/tournaments', <TournamentsPage />)
    expect(await screen.findByText('Online · 10+5')).toBeInTheDocument()
    expect(screen.getByText('Online · 3 days')).toBeInTheDocument()
    expect(screen.getAllByText(/^Online ·/)).toHaveLength(2)
    expect(screen.getByText(/^Starts /)).toBeInTheDocument()
  })
})

describe('an online tournament being played', () => {
  const mine = match(11, 1, kari, ola, { onlineGameId: 21, online: online(21, kari, ola) })
  const theirs = match(12, 1, per, liv, {
    onlineGameId: 22,
    status: 'COMPLETED',
    result: 'BLACK_WIN',
    winner: liv,
    online: online(22, per, liv, { status: 'FINISHED', result: 'BLACK_WIN', endReason: 'RESIGNATION', turn: 'BLACK' }),
  })

  it('shows the round as live cards, your own game first with a button to play it', async () => {
    vi.mocked(tournamentsApi.get).mockResolvedValue(detail({}, { rounds: [{ number: 1, name: 'Round 1', matches: [theirs, mine] }] }))
    at('/tournaments/4', '/tournaments/:id', <TournamentDetailPage />)
    const panel = (await screen.findByRole('heading', { name: td.liveRound('Round 1') })).closest('section')!
    const cards = within(panel).getAllByRole('listitem')
    expect(within(cards[0]).getByText(td.yourGame)).toBeInTheDocument()
    const play = within(cards[0]).getByRole('link')
    expect(play).toHaveAttribute('href', '/play/21')
    expect(within(play).getByText(td.yourMove)).toBeInTheDocument()
    expect(within(cards[0]).getAllByRole('timer')).toHaveLength(2)
    // The other game is over: its result, and a link to watch it
    expect(within(cards[1]).getByRole('link')).toHaveAttribute('href', '/play/22')
    expect(within(cards[1]).getByText(`0–1 · ${en.play.endReasons.RESIGNATION}`)).toBeInTheDocument()
    expect(screen.getByText(td.onlineMeta('10+5', true), { exact: false })).toBeInTheDocument()
    // No logging by hand
    expect(screen.queryByRole('link', { name: td.log })).not.toBeInTheDocument()
  })

  it('lets a player withdraw after confirming', async () => {
    const d = detail({}, { rounds: [{ number: 1, name: 'Round 1', matches: [mine] }] })
    vi.mocked(tournamentsApi.get).mockResolvedValue(d)
    vi.mocked(tournamentsApi.action).mockResolvedValue({ ...d, canWithdraw: false })
    at('/tournaments/4', '/tournaments/:id', <TournamentDetailPage />)
    await userEvent.click(await screen.findByRole('button', { name: td.withdraw }))
    const dialog = screen.getByRole('dialog')
    expect(within(dialog).getByRole('heading', { name: td.withdrawTitle })).toBeInTheDocument()
    expect(within(dialog).getByText(td.withdrawBody)).toBeInTheDocument()
    await userEvent.click(within(dialog).getByRole('button', { name: td.withdraw }))
    await waitFor(() => expect(tournamentsApi.action).toHaveBeenCalledWith(4, 'withdraw'))
    expect(await screen.findByText(td.withdrawn)).toBeInTheDocument()
  })

  it('gives the organiser a button for the next round when rounds are started by hand', async () => {
    const done = match(11, 1, kari, ola, {
      status: 'COMPLETED',
      result: 'WHITE_WIN',
      winner: kari,
      onlineGameId: 21,
      online: online(21, kari, ola, { status: 'FINISHED', result: 'WHITE_WIN', endReason: 'CHECKMATE' }),
    })
    const d = detail({ autoAdvance: false }, { rounds: [{ number: 1, name: 'Round 1', matches: [done, theirs] }], canManage: true, canStartNextRound: true, nextRound: 2, canWithdraw: false })
    vi.mocked(tournamentsApi.get).mockResolvedValue(d)
    vi.mocked(tournamentsApi.action).mockResolvedValue({ ...d, summary: { ...d.summary, onlineRound: 2 }, canStartNextRound: false, nextRound: null })
    at('/tournaments/4', '/tournaments/:id', <TournamentDetailPage />)
    expect(await screen.findByText(td.roundOver(2))).toBeInTheDocument()
    await userEvent.click(screen.getByRole('button', { name: td.startRound(2) }))
    await waitFor(() => expect(tournamentsApi.action).toHaveBeenCalledWith(4, 'next-round'))
    expect(await screen.findByText(td.roundStarted(2))).toBeInTheDocument()
  })

  it('tells everyone else that the organiser starts the next round', async () => {
    const d = detail({ autoAdvance: false }, { rounds: [{ number: 1, name: 'Round 1', matches: [theirs] }], nextRound: 2 })
    vi.mocked(tournamentsApi.get).mockResolvedValue(d)
    at('/tournaments/4', '/tournaments/:id', <TournamentDetailPage />)
    expect(await screen.findByText(td.waitingForOrganiser(2))).toBeInTheDocument()
    expect(screen.queryByRole('button', { name: td.startRound(2) })).not.toBeInTheDocument()
  })

  it('says when a game was lost by withdrawing, and a pairing forfeited without a game is a walkover', async () => {
    const withdrew = match(14, 1, kari, ola, {
      status: 'COMPLETED',
      result: 'BLACK_WIN',
      winner: ola,
      onlineGameId: 24,
      online: online(24, kari, ola, { status: 'FINISHED', result: 'BLACK_WIN', endReason: 'WITHDREW' }),
    })
    const noGame = match(15, 1, per, liv, { status: 'COMPLETED', result: 'WHITE_WIN', winner: per, forfeit: 'BLACK' })
    vi.mocked(tournamentsApi.get).mockResolvedValue(detail({}, { rounds: [{ number: 1, name: 'Round 1', matches: [withdrew, noGame] }] }))
    at('/tournaments/4', '/tournaments/:id', <TournamentDetailPage />)
    expect(await screen.findByText(`0–1 · ${td.withdrewFrom('Kari Nordmann')}`)).toBeInTheDocument()
    expect(screen.queryByText(td.forfeitBy('Kari Nordmann'), { exact: false })).not.toBeInTheDocument()
    expect(screen.getByText(td.withdrewForfeit('Liv Berg'))).toBeInTheDocument()
  })

  it('names each card link by what it shows, for screen readers', async () => {
    vi.mocked(tournamentsApi.get).mockResolvedValue(detail({}, { rounds: [{ number: 1, name: 'Round 1', matches: [mine, theirs] }] }))
    at('/tournaments/4', '/tournaments/:id', <TournamentDetailPage />)
    const other = await screen.findByRole('link', { name: new RegExp(`Per Olsen.*Liv Berg.*0–1 · ${en.play.endReasons.RESIGNATION}`) })
    expect(other).toHaveAttribute('href', '/play/22')
    expect(other).toHaveAccessibleName(expect.stringContaining(td.watchGame))
    expect(screen.getByRole('link', { name: new RegExp(`Kari Nordmann.*${td.yourMove}`) })).toHaveAttribute('href', '/play/21')
  })

  it('shows forfeits and who rests', async () => {
    const forfeited = match(13, 1, kari, ola, { status: 'COMPLETED', forfeit: 'BOTH', onlineGameId: 23, online: online(23, kari, ola, { status: 'ABORTED', endReason: 'FORFEIT' }) })
    const d = detail(
      { format: 'ROUND_ROBIN' },
      { rounds: [{ number: 1, name: 'Round 1', matches: [forfeited] }], participants: [kari, ola, per].map((p, i) => ({ player: p, seed: i + 1, withdrawn: false })) },
    )
    vi.mocked(tournamentsApi.get).mockResolvedValue(d)
    at('/tournaments/4', '/tournaments/:id', <TournamentDetailPage />)
    expect(await screen.findByText(td.neitherShowed)).toBeInTheDocument()
    expect(screen.getByText(td.restsThisRound('Per Olsen'))).toBeInTheDocument()
    expect(screen.getByText(td.forfeitShort)).toBeInTheDocument()
  })
})

describe('an online tournament waiting to start', () => {
  it('shows when it starts and whether it starts by itself', async () => {
    vi.mocked(tournamentsApi.get).mockResolvedValue(
      detail({ status: 'REGISTRATION', onlineRound: null, startsAt: '2030-12-19T18:00:00Z', autoStart: true }, { currentRound: null, canWithdraw: false }),
    )
    at('/tournaments/4', '/tournaments/:id', <TournamentDetailPage />)
    expect(await screen.findByText(/^Starts /)).toBeInTheDocument()
    expect(screen.getByText(td.startsItself(3))).toBeInTheDocument()
    expect(screen.queryByRole('heading', { name: /the games/ })).not.toBeInTheDocument()
  })

  it('once the start time has passed, says the organiser starts it rather than that it starts by itself', async () => {
    vi.mocked(tournamentsApi.get).mockResolvedValue(
      detail({ status: 'REGISTRATION', onlineRound: null, startsAt: '2020-12-19T18:00:00Z', autoStart: true }, { currentRound: null, canWithdraw: false }),
    )
    at('/tournaments/4', '/tournaments/:id', <TournamentDetailPage />)
    expect(await screen.findByText(td.startTimePassed)).toBeInTheDocument()
    expect(screen.queryByText(td.startsItself(3))).not.toBeInTheDocument()
  })
})
