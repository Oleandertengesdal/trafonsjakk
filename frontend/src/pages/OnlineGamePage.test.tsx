import { QueryClientProvider } from '@tanstack/react-query'
import { act, cleanup, fireEvent, render, screen, waitFor, within } from '@testing-library/react'
import userEvent from '@testing-library/user-event'
import { MemoryRouter, Route, Routes } from 'react-router'
import { beforeEach, describe, expect, it, vi } from 'vitest'
import { ApiError } from '../api/client'
import { gamesApi, onlineApi } from '../api/endpoints'
import { queryClient } from '../api/queryClient'
import { LOBBY_KEY } from '../api/lobbyCache'
import type { Lobby, OnlineGame } from '../api/types'
import { ToastProvider } from '../components/ui/Toast'
import { en } from '../i18n/en'
import { I18nProvider } from '../i18n/I18nProvider'
import { kari, ola, pendingGame } from '../test/fixtures'
import { playCapture, playEnd, playLowTime, playMove, setSoundOn, soundOn } from '../lib/sounds'
import { OnlineGamePage } from './OnlineGamePage'

vi.mock('../api/endpoints', () => ({
  onlineApi: {
    get: vi.fn(),
    move: vi.fn(),
    resign: vi.fn(),
    abort: vi.fn(),
    offerDraw: vi.fn(),
    acceptDraw: vi.fn(),
    declineDraw: vi.fn(),
    rematch: vi.fn(),
    chat: vi.fn(),
  },
  gamesApi: { get: vi.fn() },
}))
// The review and the comments have tests of their own; here it's enough that they show up, with what
vi.mock('../components/chess/GameViewer', () => ({
  default: (props: { gameId?: number; moves: string; orientation: string }) => (
    <div data-testid="viewer" data-game-id={props.gameId ?? ''} data-moves={props.moves} data-orientation={props.orientation} />
  ),
}))
vi.mock('../components/chess/GameComments', () => ({ GameComments: ({ game }: { game: { id: number } }) => <div data-testid="comments">{game.id}</div> }))
vi.mock('../components/chess/KudosButton', () => ({ KudosButton: () => <div data-testid="kudos" /> }))
vi.mock('../api/queryClient', async (orig) => ({ ...(await orig<object>()), invalidateResults: vi.fn() }))
// How often the board is drawn (the real board still draws)
const boardRenders = vi.hoisted(() => ({ count: 0 }))
vi.mock('react-chessboard', async (importOriginal) => {
  const real = await importOriginal<typeof import('react-chessboard')>()
  return {
    ...real,
    Chessboard: (props: Parameters<typeof real.Chessboard>[0]) => {
      boardRenders.count++
      return <real.Chessboard {...props} />
    },
  }
})
vi.mock('../lib/sounds', () => ({
  playMove: vi.fn(),
  playCapture: vi.fn(),
  playCheck: vi.fn(),
  playEnd: vi.fn(),
  playLowTime: vi.fn(),
  unlockSound: vi.fn(),
  soundOn: vi.fn(() => true),
  setSoundOn: vi.fn(),
}))

const p = en.play
const START = 'rnbqkbnr/pppppppp/8/8/8/8/PPPPPPPP/RNBQKBNR w KQkq - 0 1'
const AFTER_E4 = 'rnbqkbnr/pppppppp/8/8/4P3/8/PPPP1PPP/RNBQKBNR b KQkq e3 0 1'
const AFTER_E5 = 'rnbqkbnr/pppp1ppp/8/4p3/4P3/8/PPPP1PPP/RNBQKBNR w KQkq e6 0 2'

const game = (over: Partial<OnlineGame> = {}): OnlineGame => ({
  id: 9,
  white: kari,
  black: ola,
  rated: true,
  timeControl: { kind: 'LIVE', initialSeconds: 600, incrementSeconds: 5, daysPerMove: 0, label: '10+5' },
  status: 'ACTIVE',
  result: null,
  endReason: null,
  moves: null,
  plies: 0,
  lastMove: null,
  fen: START,
  turn: 'WHITE',
  clock: {
    whiteMs: 600_000,
    blackMs: 600_000,
    running: true,
    toMove: 'WHITE',
    serverTime: new Date().toISOString(),
    firstMoveBy: new Date(Date.now() + 60_000).toISOString(),
    deadline: null,
  },
  drawOfferBy: null,
  myColour: 'WHITE',
  canAbort: true,
  gameId: null,
  ratingChange: null,
  stakes: null,
  chat: [],
  startedAt: new Date().toISOString(),
  endedAt: null,
  version: 0,
  tournament: null,
  ...over,
})

function renderPage() {
  localStorage.setItem('tf-lang', 'en')
  queryClient.clear()
  const utils = render(
    <QueryClientProvider client={queryClient}>
      <I18nProvider>
        <ToastProvider>
          <MemoryRouter initialEntries={['/play/9']}>
            <Routes>
              <Route path="/play/:id" element={<OnlineGamePage />} />
              <Route path="/play" element={<p>lobby</p>} />
            </Routes>
          </MemoryRouter>
        </ToastProvider>
      </I18nProvider>
    </QueryClientProvider>,
  )
  const square = (sq: string) => {
    const el = utils.container.querySelector(`[data-square="${sq}"]`)
    if (!el) throw new Error(`no square ${sq}`)
    return el
  }
  const tap = (...squares: string[]) => {
    for (const sq of squares) act(() => fireEvent.click(square(sq)))
  }
  return { ...utils, square, tap }
}

describe('OnlineGamePage', () => {
  beforeEach(() => {
    vi.resetAllMocks()
    // jsdom has no layout; the board measures squares to animate moves
    vi.spyOn(Element.prototype, 'getBoundingClientRect').mockReturnValue({
      x: 0, y: 0, top: 0, left: 0, bottom: 40, right: 40, width: 40, height: 40, toJSON: () => ({}),
    } as DOMRect)
  })

  it('takes the game off "your move" everywhere (home, Play, the badge) as soon as you have moved', async () => {
    // Regression: those read the lobby, fetched every 30 s, so "your move" stayed up long after the move
    vi.mocked(onlineApi.get).mockResolvedValue(game())
    vi.mocked(onlineApi.move).mockResolvedValue(game({ plies: 1, turn: 'BLACK', version: 1, lastMove: 'e2e4' }))
    const r = renderPage()
    const lobby = { challengesToMe: [], myChallenges: [], openChallenges: [], myGames: [game()], myTurn: [game()], playing: [game()], recent: [] }
    queryClient.setQueryData(LOBBY_KEY, lobby)
    await screen.findByText(p.yourMove)
    await waitFor(() => r.square('e2'))
    r.tap('e2', 'e4')
    await waitFor(() => expect(queryClient.getQueryData<Lobby>(LOBBY_KEY)?.myTurn).toEqual([]))
    expect(queryClient.getQueryData<Lobby>(LOBBY_KEY)?.myGames[0].turn).toBe('BLACK')
  })

  it('puts the game on "your move" everywhere as soon as the page sees the opponent move', async () => {
    const waitingGame = game({ plies: 1, turn: 'BLACK', lastMove: 'e2e4', version: 1 })
    vi.mocked(onlineApi.get).mockResolvedValue(waitingGame)
    renderPage()
    queryClient.setQueryData(LOBBY_KEY, { challengesToMe: [], myChallenges: [], openChallenges: [], myGames: [waitingGame], myTurn: [], playing: [], recent: [] })
    await screen.findByText(p.waitingForMove(ola.realName))
    vi.mocked(onlineApi.get).mockResolvedValue(game({ plies: 2, version: 2 }))
    await act(() => queryClient.refetchQueries({ queryKey: ['online', 9] }))
    await waitFor(() => expect(queryClient.getQueryData<Lobby>(LOBBY_KEY)?.myTurn.map((g) => g.id)).toEqual([9]))
  })

  it('sends a move with the ply it was made on and how long it took, and shows it straight away', async () => {
    vi.mocked(onlineApi.get).mockResolvedValue(game())
    let resolve: (g: OnlineGame) => void = () => {}
    vi.mocked(onlineApi.move).mockImplementation(() => new Promise((r) => (resolve = r)))
    const r = renderPage()
    expect(await screen.findByText(p.yourMove)).toBeInTheDocument()
    await waitFor(() => r.square('e2'))
    r.tap('e2', 'e4')
    expect(onlineApi.move).toHaveBeenCalledWith(9, 'e2e4', 0, expect.any(Number))
    // Shown before the server answers
    await waitFor(() => expect(r.square('e4').querySelector('[data-piece="wP"]')).not.toBeNull())
    expect(r.square('e2').querySelector('[data-piece]')).toBeNull()
    act(() =>
      resolve(game({ fen: AFTER_E4, plies: 1, turn: 'BLACK', lastMove: 'e2e4', moves: '1. e4', version: 1, clock: { ...game().clock, toMove: 'BLACK' } })),
    )
    expect(await screen.findByText(p.waitingForMove(ola.realName))).toBeInTheDocument()
    expect(screen.getByText('e4')).toBeInTheDocument()
    // The last move is marked on the board
    expect(r.square('e2').querySelector('[data-last-move]')).not.toBeNull()
    expect(r.square('e4').querySelector('[data-last-move]')).not.toBeNull()
    expect(r.square('d2').querySelector('[data-last-move]')).toBeNull()
  })

  it('does not let you move when it is not your turn, nor a spectator at all', async () => {
    vi.mocked(onlineApi.get).mockResolvedValue(game({ myColour: null, canAbort: false }))
    const r = renderPage()
    expect(await screen.findByText(p.spectating)).toBeInTheDocument()
    await waitFor(() => r.square('e2'))
    r.tap('e2', 'e4')
    expect(onlineApi.move).not.toHaveBeenCalled()
    expect(screen.queryByRole('button', { name: p.resign })).not.toBeInTheDocument()
    expect(screen.queryByRole('button', { name: p.abort })).not.toBeInTheDocument()
  })

  it('shows what the server has when a move is refused', async () => {
    vi.mocked(onlineApi.get).mockResolvedValue(game())
    vi.mocked(onlineApi.move).mockRejectedValue(new ApiError(409, 'stale', { code: 'online.out_of_date' }))
    const r = renderPage()
    await screen.findByText(p.yourMove)
    await waitFor(() => r.square('e2'))
    r.tap('e2', 'e4')
    expect(await screen.findByText(en.errors.codes['online.out_of_date'] as string)).toBeInTheDocument()
    await waitFor(() => expect(onlineApi.get).toHaveBeenCalledTimes(2))
  })

  it('counts the clocks down and offers cancelling only before both have moved', async () => {
    vi.mocked(onlineApi.get).mockResolvedValue(
      game({ plies: 2, canAbort: false, clock: { ...game().clock, firstMoveBy: null, whiteMs: 15_000 } }),
    )
    renderPage()
    expect(await screen.findByRole('timer', { name: p.clockOf(kari.realName) })).toHaveTextContent(/^0:1[45]\.\d$/)
    expect(screen.getByRole('timer', { name: p.clockOf(ola.realName) })).toHaveTextContent('10:00')
    expect(screen.queryByRole('button', { name: p.abort })).not.toBeInTheDocument()
    expect(screen.getByRole('button', { name: p.offerDraw })).toBeInTheDocument()
  })

  it("doesn't draw the board again for every tick of the clocks", async () => {
    vi.mocked(onlineApi.get).mockResolvedValue(game({ plies: 2, canAbort: false, clock: { ...game().clock, firstMoveBy: null, whiteMs: 15_000 } }))
    renderPage()
    const clock = await screen.findByRole('timer', { name: p.clockOf(kari.realName) })
    await waitFor(() => expect(document.querySelector('[data-square="e2"]')).toBeInTheDocument())
    const shown = clock.textContent
    const before = boardRenders.count
    for (let i = 0; i < 7; i++) await act(() => new Promise((r) => setTimeout(r, 100)))
    expect(clock.textContent).not.toBe(shown)
    expect(boardRenders.count - before).toBeLessThanOrEqual(1)
  })

  it('resigns after asking', async () => {
    vi.mocked(onlineApi.get).mockResolvedValue(game({ plies: 2, canAbort: false, clock: { ...game().clock, firstMoveBy: null, whiteMs: 15_000 } }))
    vi.mocked(onlineApi.resign).mockResolvedValue(
      game({ status: 'FINISHED', result: 'BLACK_WIN', endReason: 'RESIGNATION', gameId: 77, ratingChange: { white: { before: 1520, after: 1508 }, black: { before: 1500, after: 1512 } }, clock: { ...game().clock, running: false } }),
    )
    renderPage()
    await userEvent.click(await screen.findByRole('button', { name: p.resign }))
    const dialog = await screen.findByRole('dialog')
    await userEvent.click(within(dialog).getByRole('button', { name: p.resign }))
    expect(onlineApi.resign).toHaveBeenCalledWith(9)
    expect(await screen.findByText(p.outcome.BLACK_WIN(ola.realName))).toBeInTheDocument()
    expect(screen.getByText(p.endReasons.RESIGNATION)).toBeInTheDocument()
    // The board stays, with the result coming up over it: your new rating, and what's next
    const end = await screen.findByRole('dialog', { name: p.youLost })
    expect(within(end).getAllByText('1508').length).toBeGreaterThan(0)
    expect(within(end).getByRole('button', { name: p.rematch })).toBeInTheDocument()
    expect(screen.queryByRole('link', { name: p.openGame })).not.toBeInTheDocument()
    // Going on leads to the review, from its top
    const scrollTo = vi.spyOn(window, 'scrollTo').mockImplementation(() => {})
    await userEvent.click(within(end).getByRole('button', { name: p.seeReview }))
    expect(screen.getByRole('link', { name: p.openGame })).toHaveAttribute('href', '/games/77')
    expect(screen.queryByRole('dialog', { name: p.youLost })).not.toBeInTheDocument()
    expect(scrollTo).toHaveBeenCalledWith(0, 0)
  })

  it('answers a draw offer', async () => {
    vi.mocked(onlineApi.get).mockResolvedValue(game({ plies: 4, canAbort: false, drawOfferBy: ola.id, clock: { ...game().clock, firstMoveBy: null } }))
    vi.mocked(onlineApi.acceptDraw).mockResolvedValue(
      game({ status: 'FINISHED', result: 'DRAW', endReason: 'AGREEMENT', clock: { ...game().clock, running: false } }),
    )
    renderPage()
    expect(await screen.findByText(p.drawOfferedToYou(ola.realName))).toBeInTheDocument()
    expect(screen.queryByRole('button', { name: p.offerDraw })).not.toBeInTheDocument()
    await userEvent.click(screen.getByRole('button', { name: p.acceptDraw }))
    expect(await screen.findByText(p.endReasons.AGREEMENT)).toBeInTheDocument()
  })

  it('shows the result with the rating change, and offers a rematch', async () => {
    vi.mocked(onlineApi.get).mockResolvedValue(
      game({
        status: 'FINISHED',
        result: 'WHITE_WIN',
        endReason: 'TIMEOUT',
        gameId: 5,
        ratingChange: { white: { before: 1500, after: 1612 }, black: { before: 1500, after: 1388 } },
        clock: { ...game().clock, running: false },
      }),
    )
    vi.mocked(onlineApi.rematch).mockResolvedValue({} as never)
    renderPage()
    expect(await screen.findByText(p.outcome.WHITE_WIN(kari.realName))).toBeInTheDocument()
    expect(screen.getByText(p.endReasons.TIMEOUT)).toBeInTheDocument()
    expect(screen.getByText('1612')).toBeInTheDocument()
    expect(screen.getByText(p.countsOnline)).toBeInTheDocument()
    await userEvent.click(screen.getByRole('button', { name: p.rematch }))
    expect(onlineApi.rematch).toHaveBeenCalledWith(9)
    expect(await screen.findByText('lobby')).toBeInTheDocument()
  })

  it('after the first answer, only asks whether anything changed', async () => {
    vi.mocked(onlineApi.get).mockResolvedValue(game({ version: 7 }))
    renderPage()
    await screen.findByText(p.yourMove)
    expect(onlineApi.get).toHaveBeenNthCalledWith(1, 9, undefined)
    // Nothing new (the server answered 204): the page keeps what it has
    vi.mocked(onlineApi.get).mockResolvedValue(undefined)
    await act(() => queryClient.refetchQueries({ queryKey: ['online', 9] }))
    expect(onlineApi.get).toHaveBeenLastCalledWith(9, 7)
    expect(screen.getByText(p.yourMove)).toBeInTheDocument()
  })

  it('shows the players what winning, drawing or losing would do to their rating', async () => {
    vi.mocked(onlineApi.get).mockResolvedValue(game({ stakes: { win: 9, draw: -1, loss: -11 } }))
    renderPage()
    const stakes = await screen.findByRole('list', { name: p.stakes })
    expect(within(stakes).getByText(p.stakesWin).parentElement).toHaveTextContent('+9')
    expect(within(stakes).getByText(p.stakesDraw).parentElement).toHaveTextContent('−1')
    expect(within(stakes).getByText(p.stakesLoss).parentElement).toHaveTextContent('−11')
  })

  it('asks which piece a pawn becomes, with the pieces on the board', async () => {
    const promoting = '7k/1P6/8/8/8/8/8/4K3 w - - 0 1'
    vi.mocked(onlineApi.get).mockResolvedValue(game({ fen: promoting, plies: 20, canAbort: false, clock: { ...game().clock, firstMoveBy: null } }))
    vi.mocked(onlineApi.move).mockReturnValue(new Promise(() => {}))
    const r = renderPage()
    await screen.findByText(p.yourMove)
    await waitFor(() => r.square('b7'))
    r.tap('b7', 'b8')
    const picker = screen.getByRole('group', { name: en.moves.promoteTo })
    expect(onlineApi.move).not.toHaveBeenCalled()
    await userEvent.click(within(picker).getByRole('button', { name: en.moves.knight }))
    expect(onlineApi.move).toHaveBeenCalledWith(9, 'b7b8n', 20, expect.any(Number))
    expect(screen.queryByRole('group', { name: en.moves.promoteTo })).not.toBeInTheDocument()
  })

  it('lets the players talk', async () => {
    const sent = new Date().toISOString()
    vi.mocked(onlineApi.get).mockResolvedValue(game({ chat: [{ id: 1, authorId: ola.id, text: 'Lykke til!', sentAt: sent }] }))
    vi.mocked(onlineApi.chat).mockResolvedValue(
      game({ version: 1, chat: [{ id: 1, authorId: ola.id, text: 'Lykke til!', sentAt: sent }, { id: 2, authorId: kari.id, text: 'takk', sentAt: sent }] }),
    )
    renderPage()
    const log = await screen.findByRole('log', { name: p.chat })
    expect(within(log).getByText('Lykke til!')).toBeInTheDocument()
    const box = screen.getByRole('textbox', { name: p.chatLabel })
    await userEvent.type(box, 'takk{Enter}')
    expect(onlineApi.chat).toHaveBeenCalledWith(9, 'takk')
    expect(await within(log).findByText('takk')).toBeInTheDocument()
    expect(box).toHaveValue('')
    // A quick reply is one tap
    await userEvent.click(screen.getByRole('button', { name: p.quickReplies[0] }))
    expect(onlineApi.chat).toHaveBeenLastCalledWith(9, p.quickReplies[0])
  })

  it('keeps what you wrote when a message could not be sent', async () => {
    vi.mocked(onlineApi.get).mockResolvedValue(game())
    vi.mocked(onlineApi.chat).mockRejectedValue(new ApiError(429, 'slow', { code: 'online.chat_too_fast' }))
    renderPage()
    const box = await screen.findByRole('textbox', { name: p.chatLabel })
    await userEvent.type(box, 'hei{Enter}')
    expect(await screen.findByText(en.errors.codes['online.chat_too_fast'] as string)).toBeInTheDocument()
    expect(box).toHaveValue('hei')
  })

  it('pops up a new message from the opponent on a phone, where the chat is below the board', async () => {
    vi.stubGlobal('matchMedia', (q: string) => ({ matches: !q.includes('min-width'), addEventListener() {}, removeEventListener() {} }))
    try {
      vi.mocked(onlineApi.get).mockResolvedValue(game())
      renderPage()
      await screen.findByRole('log', { name: p.chat })
      vi.mocked(onlineApi.get).mockResolvedValue(game({ version: 1, chat: [{ id: 4, authorId: ola.id, text: 'Lykke til!', sentAt: new Date().toISOString() }] }))
      await act(() => queryClient.refetchQueries({ queryKey: ['online', 9] }))
      expect(await screen.findByText(`${ola.realName}: Lykke til!`)).toBeInTheDocument()
    } finally {
      vi.unstubAllGlobals()
    }
  })

  it('has no chat for someone watching', async () => {
    vi.mocked(onlineApi.get).mockResolvedValue(game({ myColour: null, canAbort: false }))
    renderPage()
    await screen.findByText(p.spectating)
    expect(screen.queryByRole('log', { name: p.chat })).not.toBeInTheDocument()
    expect(screen.queryByRole('textbox', { name: p.chatLabel })).not.toBeInTheDocument()
  })

  it('becomes the review of the game when it is over, with the chat and the comments', async () => {
    vi.mocked(onlineApi.get).mockResolvedValue(
      game({
        status: 'FINISHED',
        result: 'BLACK_WIN',
        endReason: 'CHECKMATE',
        moves: '1. f3 e5 2. g4 Qh4#',
        plies: 4,
        gameId: 5,
        myColour: 'BLACK',
        clock: { ...game().clock, running: false },
      }),
    )
    vi.mocked(gamesApi.get).mockResolvedValue(pendingGame({ id: 5, status: 'CONFIRMED' }))
    renderPage()
    const viewer = await screen.findByTestId('viewer')
    expect(viewer).toHaveAttribute('data-moves', '1. f3 e5 2. g4 Qh4#')
    expect(viewer).toHaveAttribute('data-game-id', '5')
    expect(viewer).toHaveAttribute('data-orientation', 'black')
    expect(gamesApi.get).toHaveBeenCalledWith(5)
    expect(await screen.findByTestId('comments')).toHaveTextContent('5')
    expect(screen.getByTestId('kudos')).toBeInTheDocument()
    expect(screen.getByRole('textbox', { name: p.chatLabel })).toBeInTheDocument()
  })

  it('reviews a casual game too, which has nothing to comment on', async () => {
    vi.mocked(onlineApi.get).mockResolvedValue(
      game({ rated: false, status: 'FINISHED', result: 'DRAW', endReason: 'AGREEMENT', moves: '1. e4 e5', plies: 2, clock: { ...game().clock, running: false } }),
    )
    renderPage()
    expect(await screen.findByTestId('viewer')).toHaveAttribute('data-game-id', '')
    expect(screen.queryByTestId('comments')).not.toBeInTheDocument()
    expect(gamesApi.get).not.toHaveBeenCalled()
  })

  const daily = (over: Partial<OnlineGame> = {}) =>
    game({
      timeControl: { kind: 'DAILY', initialSeconds: 0, incrementSeconds: 0, daysPerMove: 3, label: '3d' },
      fen: 'rnbqkbnr/pppp1ppp/8/4p3/4P3/8/PPPP1PPP/RNBQKBNR w KQkq - 0 2',
      moves: '1. e4 e5',
      plies: 2,
      canAbort: false,
      ...over,
    })

  it('lets you explore the position in a daily game: moves for both sides, nothing sent', async () => {
    vi.mocked(onlineApi.get).mockResolvedValue(daily())
    const r = renderPage()
    await screen.findByText(p.yourMove)
    await userEvent.click(screen.getByRole('button', { name: p.explore }))
    expect(screen.getByText(p.exploreHint)).toBeInTheDocument()
    await waitFor(() => r.square('g1'))
    r.tap('g1', 'f3')
    r.tap('b8', 'c6') // the opponent's side too
    await waitFor(() => expect(r.square('c6').querySelector('[data-piece="bN"]')).not.toBeNull())
    expect(onlineApi.move).not.toHaveBeenCalled()

    await userEvent.click(screen.getByRole('button', { name: p.exploreClose }))
    expect(screen.queryByText(p.exploreHint)).not.toBeInTheDocument()
    await waitFor(() => expect(r.square('g1').querySelector('[data-piece="wN"]')).not.toBeNull())
    expect(r.square('c6').querySelector('[data-piece]')).toBeNull()
    // And the real game goes on as before
    r.tap('g1', 'f3')
    expect(onlineApi.move).toHaveBeenCalledWith(9, 'g1f3', 2, expect.any(Number))
  })

  it('lets someone watching a daily game explore too', async () => {
    vi.mocked(onlineApi.get).mockResolvedValue(daily({ myColour: null }))
    renderPage()
    await screen.findByText(p.spectating)
    expect(screen.getByRole('button', { name: p.explore })).toBeInTheDocument()
  })

  it('has no explore board in a clock game, nor once the game is over', async () => {
    vi.mocked(onlineApi.get).mockResolvedValue(game())
    renderPage()
    await screen.findByText(p.yourMove)
    expect(screen.queryByRole('button', { name: p.explore })).not.toBeInTheDocument()
    cleanup()
    vi.mocked(onlineApi.get).mockResolvedValue(daily({ status: 'FINISHED', result: 'DRAW', endReason: 'AGREEMENT' }))
    renderPage()
    await screen.findByTestId('viewer')
    expect(screen.queryByRole('button', { name: p.explore })).not.toBeInTheDocument()
  })

  it('says when a game was cancelled', async () => {
    vi.mocked(onlineApi.get).mockResolvedValue(game({ status: 'ABORTED', canAbort: false, clock: { ...game().clock, running: false } }))
    renderPage()
    expect(await screen.findByText(p.aborted)).toBeInTheDocument()
  })

  it('shows a 404 for a game that does not exist', async () => {
    vi.mocked(onlineApi.get).mockRejectedValue(new ApiError(404, 'nope', { code: 'online.not_found' }))
    renderPage()
    expect(await screen.findByText(en.errorPage.notFound.online.title)).toBeInTheDocument()
  })
})


describe('OnlineGamePage while playing a clock game', () => {
  const running = { firstMoveBy: null }
  // Kari (white) has played 1. e4 and waits for Ola
  const waiting = () =>
    game({ fen: AFTER_E4, plies: 1, turn: 'BLACK', lastMove: 'e2e4', moves: '1. e4', canAbort: true, clock: { ...game().clock, toMove: 'BLACK' } })
  // Ola answered 1... e5: Kari's move
  const answered = (over: Partial<OnlineGame> = {}) =>
    game({
      fen: AFTER_E5,
      plies: 2,
      turn: 'WHITE',
      lastMove: 'e7e5',
      moves: '1. e4 e5',
      canAbort: false,
      version: 2,
      clock: { ...game().clock, ...running, toMove: 'WHITE' },
      ...over,
    })
  const opponentMoves = async (next: OnlineGame) => {
    vi.mocked(onlineApi.get).mockResolvedValue(next)
    await act(() => queryClient.refetchQueries({ queryKey: ['online', 9] }))
  }

  beforeEach(() => {
    vi.resetAllMocks()
    vi.mocked(soundOn).mockReturnValue(true)
    document.title = 'Trafonsjakk'
    vi.spyOn(Element.prototype, 'getBoundingClientRect').mockReturnValue({
      x: 0, y: 0, top: 0, left: 0, bottom: 40, right: 40, width: 40, height: 40, toJSON: () => ({}),
    } as DOMRect)
  })

  it('plays a sound and says so in the tab when the opponent moves', async () => {
    vi.mocked(onlineApi.get).mockResolvedValue(waiting())
    renderPage()
    expect(await screen.findByText(p.waitingForMove(ola.realName))).toBeInTheDocument()
    // The tab names the game; "Your move" goes first when it's yours
    expect(document.title).toBe(`${kari.realName} vs ${ola.realName} · Trafonsjakk`)
    expect(playMove).not.toHaveBeenCalled()
    await opponentMoves(answered())
    expect(await screen.findByText(p.yourMove)).toBeInTheDocument()
    expect(playMove).toHaveBeenCalledTimes(1)
    expect(document.title).toBe(`${p.yourMove} · ${kari.realName} vs ${ola.realName} · Trafonsjakk`)
  })

  it('stays quiet once the sound is switched off, and the tab title goes back after the game', async () => {
    vi.mocked(onlineApi.get).mockResolvedValue(waiting())
    renderPage()
    await userEvent.click(await screen.findByRole('button', { name: p.soundOff }))
    expect(setSoundOn).toHaveBeenCalledWith(false)
    expect(screen.getByRole('button', { name: p.soundOn })).toBeInTheDocument()
    await opponentMoves(answered())
    await screen.findByText(p.yourMove)
    expect(playMove).not.toHaveBeenCalled()
    await opponentMoves(answered({ status: 'FINISHED', result: 'DRAW', endReason: 'AGREEMENT', version: 3, clock: { ...game().clock, running: false } }))
    await screen.findByText(p.endReasons.AGREEMENT)
    expect(document.title).toBe(`${kari.realName} vs ${ola.realName} · Trafonsjakk`)
  })

  it('sounds a capture differently, your own moves too, and the end of the game', async () => {
    const d5 = 'rnbqkbnr/ppp1pppp/8/3p4/4P3/8/PPPP1PPP/RNBQKBNR w KQkq d6 0 2'
    vi.mocked(onlineApi.get).mockResolvedValue(answered({ fen: d5, moves: '1. e4 d5', lastMove: 'd7d5' }))
    vi.mocked(onlineApi.move).mockReturnValue(new Promise(() => {}))
    const r = renderPage()
    await screen.findByText(p.yourMove)
    await waitFor(() => r.square('e4'))
    r.tap('e4', 'd5')
    expect(playCapture).toHaveBeenCalledTimes(1)
    expect(playMove).not.toHaveBeenCalled()
    await opponentMoves(answered({ status: 'FINISHED', result: 'WHITE_WIN', endReason: 'TIMEOUT', plies: 3, version: 3, clock: { ...game().clock, running: false } }))
    expect(await screen.findByRole('dialog', { name: p.youWon })).toBeInTheDocument()
    expect(playEnd).toHaveBeenCalledWith('won')
    expect(playCapture).toHaveBeenCalledTimes(1)
  })

  it('looks back at earlier positions, and comes back to the game when somebody moves', async () => {
    vi.mocked(onlineApi.get).mockResolvedValue(answered())
    const r = renderPage()
    await screen.findByText(p.yourMove)
    await waitFor(() => r.square('e4'))
    const cell = (sq: string) => screen.getByRole('gridcell', { name: new RegExp(`^${sq},`) })
    expect(cell('e5')).toHaveAccessibleName(/pawn/)
    fireEvent.keyDown(window, { key: 'ArrowLeft' })
    expect(cell('e5')).toHaveAccessibleName('e5, empty')
    expect(screen.getByText(p.lookingBack)).toBeInTheDocument()
    // Only to look at: no moves from an old position
    r.tap('g1', 'f3')
    expect(onlineApi.move).not.toHaveBeenCalled()
    await userEvent.click(screen.getByRole('button', { name: en.viewer.start }))
    expect(cell('e4')).toHaveAccessibleName('e4, empty')
    await userEvent.click(screen.getByRole('button', { name: p.toNow }))
    expect(cell('e5')).toHaveAccessibleName(/pawn/)

    fireEvent.keyDown(window, { key: 'Home' })
    expect(cell('e4')).toHaveAccessibleName('e4, empty')
    await opponentMoves(answered({ plies: 3, moves: '1. e4 e5 2. Nf3', lastMove: 'g1f3', turn: 'BLACK', version: 3, fen: 'rnbqkbnr/pppp1ppp/8/4p3/4P3/5N2/PPPP1PPP/RNBQKB1R b KQkq - 1 2' }))
    await waitFor(() => expect(cell('f3')).toHaveAccessibleName(/knight/))
  })

  it('shows what each player has taken, and who leads', async () => {
    vi.mocked(onlineApi.get).mockResolvedValue(answered({ fen: 'rnb1kbnr/pppp1ppp/8/4p3/4P3/8/PPPP1PP1/RNBQKBNR w KQkq - 0 5' }))
    renderPage()
    expect(await screen.findByText(p.captured(1, 8))).toBeInTheDocument()
    expect(screen.getByText(p.captured(1, 0))).toBeInTheDocument()
  })

  it('keeps the picked-up piece when the opponent moves', async () => {
    vi.mocked(onlineApi.get).mockResolvedValue(waiting())
    vi.mocked(onlineApi.move).mockReturnValue(new Promise(() => {}))
    const r = renderPage()
    await screen.findByText(p.waitingForMove(ola.realName))
    await waitFor(() => r.square('g1'))
    r.tap('g1')
    await opponentMoves(answered())
    await screen.findByText(p.yourMove)
    r.tap('f3')
    expect(onlineApi.move).toHaveBeenCalledWith(9, 'g1f3', 2, expect.any(Number))
  })

  it('warns once when your clock drops under ten seconds', async () => {
    vi.mocked(onlineApi.get).mockResolvedValue(answered({ clock: { ...game().clock, ...running, toMove: 'WHITE', whiteMs: 10_300 } }))
    renderPage()
    await screen.findByText(p.yourMove)
    expect(playLowTime).not.toHaveBeenCalled()
    await waitFor(() => expect(playLowTime).toHaveBeenCalledTimes(1), { timeout: 2_000 })
    await new Promise((r) => setTimeout(r, 400))
    expect(playLowTime).toHaveBeenCalledTimes(1)
  })

  it("does not warn about the opponent's clock", async () => {
    vi.mocked(onlineApi.get).mockResolvedValue(
      game({
        ...waiting(),
        clock: { ...game().clock, ...running, toMove: 'BLACK', blackMs: 9_000 },
      }),
    )
    renderPage()
    await screen.findByText(p.waitingForMove(ola.realName))
    await new Promise((r) => setTimeout(r, 400))
    expect(playLowTime).not.toHaveBeenCalled()
  })

  it('plays a premove the moment the opponent has moved', async () => {
    vi.mocked(onlineApi.get).mockResolvedValue(waiting())
    vi.mocked(onlineApi.move).mockResolvedValue(answered({ plies: 3, turn: 'BLACK', version: 4 }))
    const r = renderPage()
    await screen.findByText(p.waitingForMove(ola.realName))
    await waitFor(() => r.square('g1'))
    r.tap('g1', 'f3')
    expect(r.square('g1').querySelector('[data-premove]')).not.toBeNull()
    expect(r.square('f3').querySelector('[data-premove]')).not.toBeNull()
    expect(screen.getByText(p.premovesSet(1))).toBeInTheDocument()
    expect(onlineApi.move).not.toHaveBeenCalled()
    await opponentMoves(answered())
    await waitFor(() => expect(onlineApi.move).toHaveBeenCalledWith(9, 'g1f3', 2, expect.any(Number)))
    expect(onlineApi.move).toHaveBeenCalledTimes(1)
  })

  it('drops a premove that is no longer legal', async () => {
    vi.mocked(onlineApi.get).mockResolvedValue(waiting())
    const r = renderPage()
    await screen.findByText(p.waitingForMove(ola.realName))
    // Push the e-pawn again: Ola's 1... e5 blocks it
    r.tap('e4', 'e5')
    expect(r.square('e5').querySelector('[data-premove]')).not.toBeNull()
    await opponentMoves(answered())
    await screen.findByText(p.yourMove)
    await new Promise((r2) => setTimeout(r2, 50))
    expect(onlineApi.move).not.toHaveBeenCalled()
    expect(r.square('e5').querySelector('[data-premove]')).toBeNull()
  })

  it('lines up several premoves, shows them played, and plays one each turn', async () => {
    const afterNf3 = 'rnbqkbnr/pppp1ppp/8/4p3/4P3/5N2/PPPP1PPP/RNBQKB1R b KQkq - 1 2'
    const afterNc6 = 'r1bqkbnr/pppp1ppp/2n5/4p3/4P3/5N2/PPPP1PPP/RNBQKB1R w KQkq - 2 3'
    vi.mocked(onlineApi.get).mockResolvedValue(waiting())
    vi.mocked(onlineApi.move).mockResolvedValueOnce(
      answered({ fen: afterNf3, plies: 3, turn: 'BLACK', lastMove: 'g1f3', moves: '1. e4 e5 2. Nf3', version: 3, clock: { ...game().clock, ...running, toMove: 'BLACK' } }),
    )
    const r = renderPage()
    await screen.findByText(p.waitingForMove(ola.realName))
    await waitFor(() => r.square('g1'))
    r.tap('g1', 'f3')
    r.tap('f1', 'c4')
    // The board shows them as if played
    await waitFor(() => expect(r.square('f3').querySelector('[data-piece="wN"]')).not.toBeNull())
    await waitFor(() => expect(r.square('c4').querySelector('[data-piece="wB"]')).not.toBeNull())
    for (const sq of ['g1', 'f3', 'f1', 'c4']) expect(r.square(sq).querySelector('[data-premove]')).not.toBeNull()
    expect(screen.getByText(p.premovesSet(2))).toBeInTheDocument()

    await opponentMoves(answered())
    await waitFor(() => expect(onlineApi.move).toHaveBeenCalledWith(9, 'g1f3', 2, expect.any(Number)))
    expect(onlineApi.move).toHaveBeenCalledTimes(1)
    await screen.findByText(p.premovesSet(1))

    await opponentMoves(answered({ fen: afterNc6, plies: 4, lastMove: 'b8c6', moves: '1. e4 e5 2. Nf3 Nc6', version: 5 }))
    await waitFor(() => expect(onlineApi.move).toHaveBeenLastCalledWith(9, 'f1c4', 4, expect.any(Number)))
    expect(onlineApi.move).toHaveBeenCalledTimes(2)
  })

  it('drops all premoves once the next one is no longer legal', async () => {
    vi.mocked(onlineApi.get).mockResolvedValue(waiting())
    const r = renderPage()
    await screen.findByText(p.waitingForMove(ola.realName))
    await waitFor(() => r.square('g1'))
    r.tap('e4', 'e5') // blocked by Ola's 1... e5
    r.tap('g1', 'f3')
    expect(screen.getByText(p.premovesSet(2))).toBeInTheDocument()
    await opponentMoves(answered())
    await screen.findByText(p.yourMove)
    await new Promise((r2) => setTimeout(r2, 50))
    expect(onlineApi.move).not.toHaveBeenCalled()
    expect(r.container.querySelector('[data-premove]')).toBeNull()
    await waitFor(() => expect(r.square('g1').querySelector('[data-piece="wN"]')).not.toBeNull())
  })

  it('takes a premove while your own move is still on its way', async () => {
    const afterNf3 = 'rnbqkbnr/pppp1ppp/8/4p3/4P3/5N2/PPPP1PPP/RNBQKB1R b KQkq - 1 2'
    const afterNc6 = 'r1bqkbnr/pppp1ppp/2n5/4p3/4P3/5N2/PPPP1PPP/RNBQKB1R w KQkq - 2 3'
    vi.mocked(onlineApi.get).mockResolvedValue(answered())
    let resolve: (g: OnlineGame) => void = () => {}
    vi.mocked(onlineApi.move).mockImplementationOnce(() => new Promise((res) => (resolve = res)))
    const r = renderPage()
    await screen.findByText(p.yourMove)
    await waitFor(() => r.square('g1'))
    r.tap('g1', 'f3')
    expect(onlineApi.move).toHaveBeenCalledWith(9, 'g1f3', 2, expect.any(Number))
    r.tap('f1', 'c4')
    expect(r.square('c4').querySelector('[data-premove]')).not.toBeNull()
    act(() =>
      resolve(answered({ fen: afterNf3, plies: 3, turn: 'BLACK', lastMove: 'g1f3', moves: '1. e4 e5 2. Nf3', version: 3, clock: { ...game().clock, ...running, toMove: 'BLACK' } })),
    )
    await screen.findByText(p.premovesSet(1))
    await opponentMoves(answered({ fen: afterNc6, plies: 4, lastMove: 'b8c6', moves: '1. e4 e5 2. Nf3 Nc6', version: 5 }))
    await waitFor(() => expect(onlineApi.move).toHaveBeenLastCalledWith(9, 'f1c4', 4, expect.any(Number)))
  })

  it('never offers the old position again while the answer to your move lands', async () => {
    // Regression: the "waiting" mark went a tick before the new position arrived, so for a moment the
    // board was yours to move again in the old position, and a tap (or premove) there was refused
    vi.mocked(onlineApi.get).mockResolvedValue(answered())
    let resolve: (g: OnlineGame) => void = () => {}
    vi.mocked(onlineApi.move).mockImplementationOnce(() => new Promise((res) => (resolve = res)))
    const r = renderPage()
    await screen.findByText(p.yourMove)
    await waitFor(() => r.square('g1'))
    r.tap('g1', 'f3')
    r.tap('f1', 'c4')
    // The answer arrives the way a network answer does: outside any test batching
    act(() =>
      resolve(answered({ plies: 3, turn: 'BLACK', fen: 'rnbqkbnr/pppp1ppp/8/4p3/4P3/5N2/PPPP1PPP/RNBQKB1R b KQkq - 1 2', version: 3, clock: { ...game().clock, ...running, toMove: 'BLACK' } })),
    )
    expect(await screen.findByText(p.waitingForMove(ola.realName))).toBeInTheDocument()
    await new Promise((res) => setTimeout(res, 50))
    expect(onlineApi.move).toHaveBeenCalledTimes(1)
  })

  it('cancels every premove when you tap an empty square', async () => {
    vi.mocked(onlineApi.get).mockResolvedValue(waiting())
    const r = renderPage()
    await screen.findByText(p.waitingForMove(ola.realName))
    await waitFor(() => r.square('g1'))
    r.tap('g1', 'f3')
    r.tap('f1', 'c4')
    r.tap('a5')
    expect(screen.queryByText(p.premovesSet(2))).not.toBeInTheDocument()
    expect(r.container.querySelector('[data-premove]')).toBeNull()
    await waitFor(() => expect(r.square('g1').querySelector('[data-piece="wN"]')).not.toBeNull())
  })

  it('cancels a premove when you tap an empty square', async () => {
    vi.mocked(onlineApi.get).mockResolvedValue(waiting())
    const r = renderPage()
    await screen.findByText(p.waitingForMove(ola.realName))
    await waitFor(() => r.square('g1'))
    r.tap('g1', 'f3')
    expect(screen.getByText(p.premovesSet(1))).toBeInTheDocument()
    r.tap('a5')
    expect(screen.queryByText(p.premovesSet(1))).not.toBeInTheDocument()
    expect(r.square('f3').querySelector('[data-premove]')).toBeNull()
  })

  it('offers no premoves in daily games', async () => {
    vi.mocked(onlineApi.get).mockResolvedValue(
      game({
        ...waiting(),
        timeControl: { kind: 'DAILY', initialSeconds: 0, incrementSeconds: 0, daysPerMove: 3, label: '3d' },
        clock: { ...game().clock, whiteMs: 0, blackMs: 0, toMove: 'BLACK', deadline: new Date(Date.now() + 86_400_000).toISOString() },
      }),
    )
    const r = renderPage()
    await screen.findByText(p.waitingForMove(ola.realName))
    await waitFor(() => r.square('g1'))
    r.tap('g1', 'f3')
    expect(r.square('f3').querySelector('[data-premove]')).toBeNull()
  })

  it('says which tournament and round a tournament game is, links back to it, and offers no rematch', async () => {
    const ref = { id: 4, name: 'Julecupen', format: 'SWISS' as const, matchId: 30, round: 2, totalRounds: 3, game: 1, armageddon: false }
    vi.mocked(onlineApi.get).mockResolvedValue(game({ tournament: ref, canAbort: false }))
    renderPage()
    const tags = await screen.findAllByRole('link', { name: 'Julecupen · Round 2' })
    expect(tags[0]).toHaveAttribute('href', '/tournaments/4')
    // The way back goes to the tournament, and the first move can't be skipped: it would lose by forfeit
    expect(screen.getAllByRole('link', { name: /Julecupen/ }).some((a) => a.getAttribute('href') === '/tournaments/4')).toBe(true)
    expect(screen.getByText(p.firstMoveTournament('1 min'))).toBeInTheDocument()
    expect(screen.queryByRole('button', { name: p.abort })).not.toBeInTheDocument()
    // No draw before both have moved in a tournament game
    expect(screen.queryByRole('button', { name: p.offerDraw })).not.toBeInTheDocument()
  })

  it('after a tournament game: back to the tournament instead of a rematch, and a no-show says so', async () => {
    const ref = { id: 4, name: 'Julecupen', format: 'SINGLE_ELIMINATION' as const, matchId: 30, round: 1, totalRounds: 2, game: 3, armageddon: true }
    vi.mocked(onlineApi.get).mockResolvedValue(
      game({ tournament: ref, status: 'ABORTED', endReason: 'FORFEIT', canAbort: false, endedAt: new Date().toISOString() }),
    )
    renderPage()
    expect(await screen.findByText(p.noShow)).toBeInTheDocument()
    expect(screen.getByText(p.noShowBody)).toBeInTheDocument()
    expect(screen.getByRole('link', { name: p.backToTournament })).toHaveAttribute('href', '/tournaments/4')
    expect(screen.queryByRole('button', { name: p.rematch })).not.toBeInTheDocument()
    expect(screen.getAllByText('Julecupen · Semifinals · armageddon').length).toBeGreaterThan(0)
  })
})
