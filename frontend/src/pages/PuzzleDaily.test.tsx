import { QueryClient, QueryClientProvider } from '@tanstack/react-query'
import { act, fireEvent, render, screen, waitFor, within } from '@testing-library/react'
import userEvent from '@testing-library/user-event'
import { MemoryRouter, Route, Routes } from 'react-router'
import { beforeEach, describe, expect, it, vi } from 'vitest'
import { puzzlesApi } from '../api/endpoints'
import { DailyPuzzleCard } from '../components/puzzle/DailyPuzzleCard'
import { ToastProvider } from '../components/ui/Toast'
import { en } from '../i18n/en'
import { I18nProvider } from '../i18n/I18nProvider'
import { kari, ola, player } from '../test/fixtures'
import { attemptResult, daily, puzzleStats } from '../test/puzzles'
import { PuzzlesPage } from './PuzzlesPage'

vi.mock('../api/endpoints', () => ({
  puzzlesApi: {
    next: vi.fn(),
    attempt: vi.fn(),
    me: vi.fn(),
    themes: vi.fn(),
    daily: vi.fn(),
    leaderboard: vi.fn(),
    startRush: vi.fn(),
    finishRush: vi.fn(),
  },
}))
vi.mock('../auth/AuthProvider', () => ({ useAuth: () => ({ me: { id: 1, username: 'kari_nordmann' } }) }))

const p = en.puzzles

function renderAt(path: string, element = <PuzzlesPage />) {
  localStorage.setItem('tf-lang', 'en')
  const client = new QueryClient({ defaultOptions: { queries: { retry: false } } })
  const utils = render(
    <QueryClientProvider client={client}>
      <I18nProvider>
        <ToastProvider>
          <MemoryRouter initialEntries={[path]}>
            <Routes>
              <Route path="/puzzles/*" element={element} />
              <Route path="/" element={element} />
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
  const pieceOn = (sq: string) => square(sq).querySelector('[data-piece]')?.getAttribute('data-piece') ?? null
  return { ...utils, square, tap, pieceOn }
}

describe('the daily puzzle', () => {
  beforeEach(() => {
    vi.resetAllMocks()
    vi.spyOn(Element.prototype, 'getBoundingClientRect').mockReturnValue({
      x: 0, y: 0, top: 0, left: 0, bottom: 40, right: 40, width: 40, height: 40, toJSON: () => ({}),
    } as DOMRect)
    vi.mocked(puzzlesApi.me).mockResolvedValue(puzzleStats())
  })

  it('shows who solved it and how fast; your solve is reported and the list refreshed', async () => {
    vi.mocked(puzzlesApi.daily)
      .mockResolvedValueOnce(daily({ solvedBy: [{ player: ola, seconds: 75 }] }))
      .mockResolvedValue(daily({ solvedBy: [{ player: ola, seconds: 75 }, { player: kari, seconds: 9 }], mine: { solved: true, seconds: 9 } }))
    vi.mocked(puzzlesApi.attempt).mockResolvedValue(attemptResult(true, 1500, 1508))
    const r = renderAt('/puzzles/daily')
    const list = await screen.findByRole('list', { name: p.solvedToday })
    expect(within(list).getByText(ola.realName)).toBeInTheDocument()
    expect(within(list).getByText('1:15')).toBeInTheDocument()
    expect(screen.getByText(p.find.BLACK)).toBeInTheDocument()

    await waitFor(() => r.square('g5'))
    r.tap('g5', 'f3')
    await waitFor(() => expect(r.pieceOn('h1')).toBe('wK'))
    r.tap('h3', 'h2')
    expect(await screen.findByText(p.solved)).toBeInTheDocument()
    expect(puzzlesApi.attempt).toHaveBeenCalledWith('d1', true, expect.any(Number))
    expect(await screen.findByLabelText(en.rating.change('+8'))).toBeInTheDocument()
    await waitFor(() => expect(within(screen.getByRole('list', { name: p.solvedToday })).getByText(kari.realName)).toBeInTheDocument())
    expect(puzzlesApi.attempt).toHaveBeenCalledTimes(1)
    // On to the trainer from here
    expect(screen.getByRole('link', { name: p.morePuzzles })).toHaveAttribute('href', '/puzzles')
  })

  it('a wrong move counts as a miss; trying again goes on from that position, and isn’t reported again', async () => {
    vi.mocked(puzzlesApi.daily).mockResolvedValue(daily())
    vi.mocked(puzzlesApi.attempt).mockResolvedValue(attemptResult(false, 1500, 1490))
    const r = renderAt('/puzzles/daily')
    await waitFor(() => r.square('g5'))
    r.tap('g5', 'f3')
    await waitFor(() => expect(r.pieceOn('h1')).toBe('wK'))
    // Qxg3 is wrong (Qxh2 mates)
    r.tap('h3', 'g3')
    expect(await screen.findByText(p.notQuite)).toBeInTheDocument()
    await waitFor(() => expect(puzzlesApi.attempt).toHaveBeenCalledWith('d1', false, expect.any(Number)))
    await userEvent.click(screen.getByRole('button', { name: p.retry }))
    await waitFor(() => expect(r.pieceOn('h3')).toBe('bQ'))
    expect(r.pieceOn('f3')).toBe('bN')
    expect(r.pieceOn('h1')).toBe('wK')
    r.tap('h3', 'h2')
    expect(await screen.findByText(p.solved)).toBeInTheDocument()
    expect(screen.getByText(p.noLongerRated)).toBeInTheDocument()
    expect(puzzlesApi.attempt).toHaveBeenCalledTimes(1)
  })

  it('when you have done it today: your result, and another go doesn’t count', async () => {
    vi.mocked(puzzlesApi.daily).mockResolvedValue(daily({ solvedBy: [{ player: kari, seconds: 42 }], mine: { solved: true, seconds: 42 } }))
    const r = renderAt('/puzzles/daily')
    expect(await screen.findByText(p.mineSolved('0:42'))).toBeInTheDocument()
    expect(screen.getByText(p.againForFun)).toBeInTheDocument()
    await waitFor(() => r.square('h3'))
    r.tap('h3', 'h2')
    expect(await screen.findByText(p.notQuite)).toBeInTheDocument()
    expect(puzzlesApi.attempt).not.toHaveBeenCalled()
  })

  it('a puzzle you met before (in the trainer) is practice, not rated', async () => {
    vi.mocked(puzzlesApi.daily).mockResolvedValue(daily({ rated: false }))
    const r = renderAt('/puzzles/daily')
    expect(await screen.findByText(p.dailySeenBefore)).toBeInTheDocument()
    await waitFor(() => r.square('h3'))
    r.tap('h3', 'h2')
    expect(await screen.findByText(p.notQuite)).toBeInTheDocument()
    expect(puzzlesApi.attempt).not.toHaveBeenCalled()
  })

  it('nobody yet', async () => {
    vi.mocked(puzzlesApi.daily).mockResolvedValue(daily())
    renderAt('/puzzles/daily')
    expect(await screen.findByText(p.nobodyYet)).toBeInTheDocument()
  })

  it('has a card for the home page', async () => {
    vi.mocked(puzzlesApi.daily).mockResolvedValue(daily({ solvedBy: [{ player: ola, seconds: 75 }, { player: player(3, 'Per Berg'), seconds: 80 }] }))
    renderAt('/', <DailyPuzzleCard />)
    expect(await screen.findByText(p.homeOpen(2))).toBeInTheDocument()
    expect(screen.getByRole('link', { name: new RegExp(p.dailyTitle) })).toHaveAttribute('href', '/puzzles/daily')
  })

  it('the home card says when you have solved it', async () => {
    vi.mocked(puzzlesApi.daily).mockResolvedValue(daily({ mine: { solved: true, seconds: 42 } }))
    renderAt('/', <DailyPuzzleCard />)
    expect(await screen.findByText(p.homeSolved('0:42'))).toBeInTheDocument()
  })
})

describe('the puzzle leaderboard', () => {
  beforeEach(() => vi.resetAllMocks())

  it('lists puzzle ratings and the Puzzle Rush bests per mode', async () => {
    vi.mocked(puzzlesApi.leaderboard).mockResolvedValue({
      ratings: [
        { player: ola, rating: 1712, rd: 60, provisional: false, attempts: 200, solved: 150 },
        { player: kari, rating: 1490, rd: 140, provisional: true, attempts: 12, solved: 6 },
      ],
      rush: [
        { mode: 'THREE_MINUTES', entries: [{ player: kari, score: 21, at: '2026-12-01T10:00:00Z' }, { player: ola, score: 17, at: '2026-12-02T10:00:00Z' }] },
        { mode: 'SURVIVAL', entries: [] },
      ],
    })
    renderAt('/puzzles/leaderboard')
    const table = await screen.findByRole('table', { name: p.ratingsCaption })
    const [, first, second] = within(table).getAllByRole('row')
    expect(within(first).getByText(ola.realName)).toBeInTheDocument()
    expect(within(first).getByText('1712')).toBeInTheDocument()
    expect(within(second).getByText(kari.realName)).toBeInTheDocument()
    expect(within(second).getByText('?')).toBeInTheDocument()

    const three = screen.getByRole('list', { name: p.modes.THREE_MINUTES })
    const rows = within(three).getAllByRole('listitem')
    expect(rows[0]).toHaveTextContent(kari.realName)
    expect(rows[0]).toHaveTextContent('21')
    // Every mode is shown, also those nobody has played
    expect(screen.getAllByText(p.noRush)).toHaveLength(2)
  })
})
