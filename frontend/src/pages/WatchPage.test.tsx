import { focusManager, QueryClient, QueryClientProvider } from '@tanstack/react-query'
import { act, render, screen, within } from '@testing-library/react'
import userEvent from '@testing-library/user-event'
import { MemoryRouter } from 'react-router'
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'
import { onlineApi } from '../api/endpoints'
import type { Watch, WatchGame } from '../api/types'
import { Engine } from '../chess/engine'
import { watchPollMs } from '../components/play/useWatch'
import { en } from '../i18n/en'
import { I18nProvider } from '../i18n/I18nProvider'
import { kari, ola, player } from '../test/fixtures'
import { WatchPage } from './WatchPage'

vi.mock('../api/endpoints', () => ({ onlineApi: { watch: vi.fn() } }))
// Watching must never start an engine: if anything on the page loaded one, this would notice
vi.mock('../chess/engine', () => ({ Engine: { load: vi.fn() }, DEPTH: 14, ENGINE_NAME: 'Stockfish', LIVE_DEPTH: 18 }))

const w = en.watch
const AFTER_E5 = 'rnbqkbnr/pppp1ppp/8/4p3/4P3/8/PPPP1PPP/RNBQKBNR w KQkq e6 0 2'
const AFTER_D4 = 'rnbqkbnr/pppppppp/8/8/3P4/8/PPP1PPPP/RNBQKBNR b KQkq d3 0 1'

const per = player(3, 'Per Pettersen')
const pia = player(4, 'Pia Lund')

const clockGame = (over: Partial<WatchGame> = {}): WatchGame => ({
  id: 9,
  white: kari,
  black: ola,
  rated: true,
  timeControl: { kind: 'LIVE', initialSeconds: 300, incrementSeconds: 3, daysPerMove: 0, label: '5+3' },
  plies: 2,
  lastMove: 'e7e5',
  fen: AFTER_E5,
  turn: 'WHITE',
  clock: {
    whiteMs: 300_000,
    blackMs: 295_000,
    running: true,
    toMove: 'WHITE',
    serverTime: new Date().toISOString(),
    firstMoveBy: null,
    deadline: null,
  },
  myColour: null,
  startedAt: new Date().toISOString(),
  lastMoveAt: new Date().toISOString(),
  tournament: null,
  ...over,
})

const dailyGame = (over: Partial<WatchGame> = {}): WatchGame =>
  clockGame({
    id: 20,
    white: per,
    black: pia,
    timeControl: { kind: 'DAILY', initialSeconds: 0, incrementSeconds: 0, daysPerMove: 3, label: '3d' },
    plies: 1,
    lastMove: 'd2d4',
    fen: AFTER_D4,
    turn: 'BLACK',
    clock: {
      whiteMs: 259_200_000,
      blackMs: 259_200_000,
      running: true,
      toMove: 'BLACK',
      serverTime: new Date().toISOString(),
      firstMoveBy: null,
      deadline: new Date(Date.now() + 2 * 86_400_000 + 3_600_000).toISOString(),
    },
    ...over,
  })

const watch = (over: Partial<Watch> = {}): Watch => ({ version: 'v1', live: [], daily: [], ...over })

function renderPage() {
  localStorage.setItem('tf-lang', 'en')
  const client = new QueryClient({ defaultOptions: { queries: { retry: false } } })
  return render(
    <QueryClientProvider client={client}>
      <I18nProvider>
        <MemoryRouter>
          <WatchPage />
        </MemoryRouter>
      </I18nProvider>
    </QueryClientProvider>,
  )
}

const timers = () => screen.getAllByRole('timer')

describe('WatchPage', () => {
  beforeEach(() => vi.resetAllMocks())
  afterEach(() => {
    vi.useRealTimers()
    focusManager.setFocused(undefined)
  })

  it('shows the clock games first, as boards with the players, their ratings and both clocks', async () => {
    vi.mocked(onlineApi.watch).mockResolvedValue(watch({ live: [clockGame()], daily: [dailyGame()] }))
    renderPage()

    const live = await screen.findByRole('region', { name: w.live })
    const card = within(live).getByRole('link', { name: w.open(kari.realName, ola.realName, 'Blitz 5+3', kari.realName) })
    expect(card).toHaveAttribute('href', '/play/9')
    expect(within(card).getByRole('img', { name: w.board(kari.realName, ola.realName) })).toBeInTheDocument()
    expect(within(card).getByText(kari.realName)).toBeInTheDocument()
    expect(within(card).getByText(ola.realName)).toBeInTheDocument()
    expect(within(card).getAllByText('1500')).toHaveLength(2)
    expect(within(card).getByText('Blitz 5+3')).toBeInTheDocument()
    expect(within(card).getByText(w.move(2))).toBeInTheDocument()
    // Black on top, White at the bottom; the last move is marked
    const [top, bottom] = within(card).getAllByRole('timer')
    expect(top).toHaveAccessibleName(en.play.clockOf(ola.realName))
    expect(top).toHaveTextContent('4:55')
    expect(bottom).toHaveAccessibleName(en.play.clockOf(kari.realName))
    expect(card.querySelector('[data-square="e5"][data-last-move]')).not.toBeNull()

    // Then, after them, the daily games
    const daily = screen.getByRole('list', { name: w.daily })
    expect(live.compareDocumentPosition(daily) & Node.DOCUMENT_POSITION_FOLLOWING).toBeTruthy()
  })

  it('runs the clock of the side to move by itself, and only that one', async () => {
    vi.mocked(onlineApi.watch).mockResolvedValue(watch({ live: [clockGame({ clock: { ...clockGame().clock, whiteMs: 300_600 } })] }))
    renderPage()
    await screen.findAllByRole('timer')
    const [black, white] = timers()
    expect(white).toHaveTextContent('5:00')
    await act(() => new Promise((r) => setTimeout(r, 1_200)))
    expect(white).toHaveTextContent('4:59')
    expect(black).toHaveTextContent('4:55')
  })

  it('keeps the clocks still until both have made their first move', async () => {
    const waiting = clockGame({ plies: 0, lastMove: null, clock: { ...clockGame().clock, firstMoveBy: new Date(Date.now() + 60_000).toISOString() } })
    vi.mocked(onlineApi.watch).mockResolvedValue(watch({ live: [waiting] }))
    renderPage()
    expect(await screen.findByText(w.notStarted)).toBeInTheDocument()
    await act(() => new Promise((r) => setTimeout(r, 1_200)))
    expect(timers()[1]).toHaveTextContent('5:00')
  })

  it('shows low time in red on the clock of the side to move', async () => {
    vi.mocked(onlineApi.watch).mockResolvedValue(watch({ live: [clockGame({ clock: { ...clockGame().clock, whiteMs: 9_400 } })] }))
    renderPage()
    await screen.findAllByRole('timer')
    expect(timers()[1].className).toContain('bg-loss')
    expect(timers()[0].className).not.toContain('bg-loss')
  })

  it('turns the board for a player watching their own game and says it is theirs', async () => {
    vi.mocked(onlineApi.watch).mockResolvedValue(watch({ live: [clockGame({ myColour: 'BLACK' })] }))
    renderPage()
    expect(await screen.findByText(w.yours)).toBeInTheDocument()
    expect(timers()[1]).toHaveAccessibleName(en.play.clockOf(ola.realName))
  })

  it('lists daily games small, with whose move it is and the deadline', async () => {
    vi.mocked(onlineApi.watch).mockResolvedValue(watch({ daily: [dailyGame()] }))
    renderPage()
    const list = await screen.findByRole('list', { name: w.daily })
    const link = within(list).getByRole('link')
    expect(link).toHaveAttribute('href', '/play/20')
    expect(link).toHaveAccessibleName(w.open(per.realName, pia.realName, en.play.days(3), pia.realName))
    expect(within(link).getByRole('img', { name: w.board(per.realName, pia.realName) })).toBeInTheDocument()
    expect(within(link).getByText(`${w.toMove(pia.realName)} · ${w.moveBy('in 2 days')}`)).toBeInTheDocument()
    // Daily games have no clock to watch tick
    expect(screen.queryByRole('timer')).not.toBeInTheDocument()
    // No clock games: said so, with a way to start one
    expect(screen.getByText(w.noLive)).toBeInTheDocument()
    expect(screen.getByRole('link', { name: w.challenge })).toHaveAttribute('href', '/play')
  })

  it('shows six daily games, and the rest on request', async () => {
    const many = Array.from({ length: 8 }, (_, i) => dailyGame({ id: 100 + i }))
    vi.mocked(onlineApi.watch).mockResolvedValue(watch({ daily: many }))
    renderPage()
    const list = await screen.findByRole('list', { name: w.daily })
    expect(within(list).getAllByRole('link')).toHaveLength(6)
    await userEvent.click(screen.getByRole('button', { name: w.showAll(8) }))
    expect(within(list).getAllByRole('link')).toHaveLength(8)
    expect(screen.getByRole('button', { name: w.showFewer })).toHaveAttribute('aria-expanded', 'true')
  })

  it('says when nothing is being played, with a way to challenge someone', async () => {
    vi.mocked(onlineApi.watch).mockResolvedValue(watch())
    renderPage()
    expect(await screen.findByRole('heading', { name: w.emptyTitle })).toBeInTheDocument()
    expect(screen.getByText(w.emptyBody)).toBeInTheDocument()
    expect(screen.getByRole('link', { name: w.challenge })).toHaveAttribute('href', '/play')
    expect(screen.queryByRole('region', { name: w.live })).not.toBeInTheDocument()
  })

  it('asks with the version it has, and keeps its games when nothing changed', async () => {
    vi.useFakeTimers({ shouldAdvanceTime: true })
    vi.mocked(onlineApi.watch).mockResolvedValueOnce(watch({ version: 'abc', live: [clockGame()] })).mockResolvedValue(undefined)
    renderPage()
    await screen.findAllByRole('timer')
    expect(onlineApi.watch).toHaveBeenLastCalledWith(undefined)
    await act(() => vi.advanceTimersByTimeAsync(2_100))
    expect(onlineApi.watch).toHaveBeenLastCalledWith('abc')
    expect(screen.getByText(kari.realName)).toBeInTheDocument()
  })

  it('shows a move as soon as the next answer has it', async () => {
    vi.useFakeTimers({ shouldAdvanceTime: true })
    const moved = clockGame({ plies: 3, lastMove: 'g1f3', turn: 'BLACK', fen: 'rnbqkbnr/pppp1ppp/8/4p3/4P3/5N2/PPPP1PPP/RNBQKB1R b KQkq - 1 2' })
    vi.mocked(onlineApi.watch)
      .mockResolvedValueOnce(watch({ live: [clockGame()] }))
      .mockResolvedValue(watch({ version: 'v2', live: [{ ...moved, clock: { ...moved.clock, toMove: 'BLACK' } }] }))
    const { container } = renderPage()
    await screen.findAllByRole('timer')
    expect(container.querySelector('[data-square="f3"] [data-piece]')).toBeNull()
    await act(() => vi.advanceTimersByTimeAsync(2_100))
    expect(container.querySelector('[data-square="f3"] [data-piece="wN"]')).not.toBeNull()
    expect(container.querySelector('[data-square="f3"][data-last-move]')).not.toBeNull()
  })

  it('asks every 2 s while a clock game is on and every 15 s otherwise, and not while the tab is hidden', async () => {
    expect(watchPollMs(watch({ live: [clockGame()] }))).toBe(2_000)
    expect(watchPollMs(watch({ daily: [dailyGame()] }))).toBe(15_000)
    expect(watchPollMs(undefined)).toBe(15_000)

    vi.useFakeTimers({ shouldAdvanceTime: true })
    vi.mocked(onlineApi.watch).mockResolvedValue(watch({ live: [clockGame()] }))
    renderPage()
    await screen.findAllByRole('timer')
    focusManager.setFocused(false)
    await act(() => vi.advanceTimersByTimeAsync(10_000))
    expect(onlineApi.watch).toHaveBeenCalledTimes(1)
  })

  it('offers nothing that analyses a game being played', async () => {
    vi.mocked(onlineApi.watch).mockResolvedValue(watch({ live: [clockGame()], daily: [dailyGame()] }))
    renderPage()
    await screen.findAllByRole('timer')
    expect(screen.getByText(w.fairPlay)).toBeInTheDocument()
    expect(screen.queryByRole('button', { name: en.engine.toggle })).not.toBeInTheDocument()
    expect(screen.queryByText(en.engine.toggle)).not.toBeInTheDocument()
    // Every game opens the game page (the spectator's view), never a game's review or analysis
    for (const link of screen.getAllByRole('link').filter((l) => l.getAttribute('href') !== '/play')) {
      expect(link.getAttribute('href')).toMatch(/^\/play\/\d+$/)
    }
    expect(Engine.load).not.toHaveBeenCalled()
  })
})
