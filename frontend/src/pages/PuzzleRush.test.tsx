import { QueryClient, QueryClientProvider } from '@tanstack/react-query'
import { act, fireEvent, render, screen, waitFor, within } from '@testing-library/react'
import userEvent from '@testing-library/user-event'
import { MemoryRouter, Route, Routes } from 'react-router'
import { beforeEach, describe, expect, it, vi } from 'vitest'
import { ApiError } from '../api/client'
import { puzzlesApi } from '../api/endpoints'
import { ToastProvider } from '../components/ui/Toast'
import { en } from '../i18n/en'
import { I18nProvider } from '../i18n/I18nProvider'
import { puzzleStats, rushRun } from '../test/puzzles'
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

function renderRush() {
  localStorage.setItem('tf-lang', 'en')
  const client = new QueryClient({ defaultOptions: { queries: { retry: false } } })
  const utils = render(
    <QueryClientProvider client={client}>
      <I18nProvider>
        <ToastProvider>
          <MemoryRouter initialEntries={['/puzzles/rush']}>
            <Routes>
              <Route path="/puzzles/*" element={<PuzzlesPage />} />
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
  /** The id of the puzzle on the board, once it's ready to play. */
  const onBoard = (id: string) =>
    waitFor(() => {
      expect(utils.container.querySelector(`[data-rush-puzzle="${id}"] [data-puzzle-status="playing"]`)).not.toBeNull()
      square('a1')
    })
  return { ...utils, square, tap, pieceOn, onBoard }
}

const startButton = (mode: string) => screen.getByRole('button', { name: new RegExp(`^${mode}`) })

describe('Puzzle Rush', () => {
  beforeEach(() => {
    vi.resetAllMocks()
    vi.spyOn(Element.prototype, 'getBoundingClientRect').mockReturnValue({
      x: 0, y: 0, top: 0, left: 0, bottom: 40, right: 40, width: 40, height: 40, toJSON: () => ({}),
    } as DOMRect)
    vi.mocked(puzzlesApi.me).mockResolvedValue(
      puzzleStats({ rushBests: [{ mode: 'THREE_MINUTES', score: 14, at: '2026-12-01T10:00:00Z' }] }),
    )
  })

  it('shows your best per mode', async () => {
    renderRush()
    await waitFor(() => expect(startButton(p.modes.THREE_MINUTES)).toHaveTextContent(p.yourBest(14)))
    expect(startButton(p.modes.FIVE_MINUTES)).toHaveTextContent(p.noBest)
    expect(startButton(p.modes.SURVIVAL)).toHaveTextContent(p.noBest)
  })

  it('a run: a solve scores, three misses end it, and the summary shows the result', async () => {
    vi.mocked(puzzlesApi.startRush).mockResolvedValue(rushRun())
    vi.mocked(puzzlesApi.finishRush).mockResolvedValue({ score: 1, best: 14, newBest: false, rank: 2 })
    const r = renderRush()
    await userEvent.click(await screen.findByRole('button', { name: new RegExp(`^${p.modes.THREE_MINUTES}`) }))
    expect(puzzlesApi.startRush).toHaveBeenCalledWith('THREE_MINUTES')
    expect(await screen.findByRole('timer', { name: p.timeLeft })).toHaveTextContent(/^(3:00|2:59)$/)
    expect(screen.getByLabelText(p.lives(3))).toBeInTheDocument()

    await r.onBoard('r1')
    r.tap('g5', 'f3')
    await waitFor(() => expect(r.pieceOn('h1')).toBe('wK'))
    r.tap('h3', 'h2')
    await waitFor(() => expect(screen.getByLabelText(p.score)).toHaveTextContent('1'))

    expect(screen.getByText(p.rushRight)).toBeInTheDocument()

    await r.onBoard('r2')
    expect(screen.getByText(p.find.BLACK)).toBeInTheDocument()
    r.tap('h3', 'h2')
    // A miss: said so, the wrong move shown, no retry (Rush moves straight on)
    expect(await screen.findByText(p.rushWrong)).toBeInTheDocument()
    expect(r.pieceOn('h2')).toBe('bQ')
    expect(screen.queryByRole('button', { name: p.retry })).not.toBeInTheDocument()
    for (const id of ['r3', 'r4']) {
      await r.onBoard(id)
      r.tap('h3', 'h2')
    }
    expect(await screen.findByText(p.endedStrikes)).toBeInTheDocument()
    await waitFor(() => expect(puzzlesApi.finishRush).toHaveBeenCalledWith(7, [
      { id: 'r1', solved: true },
      { id: 'r2', solved: false },
      { id: 'r3', solved: false },
      { id: 'r4', solved: false },
    ]))
    expect(puzzlesApi.finishRush).toHaveBeenCalledTimes(1)
    const summary = await screen.findByRole('region', { name: p.runResults })
    expect(within(summary).getByText(p.yourBest(14))).toBeInTheDocument()
    expect(within(summary).getByText(p.rank(2))).toBeInTheDocument()
    expect(within(summary).queryByText(p.newBest)).not.toBeInTheDocument()

    vi.mocked(puzzlesApi.startRush).mockResolvedValue(rushRun({ id: 8 }))
    await userEvent.click(screen.getByRole('button', { name: p.playAgain }))
    expect(puzzlesApi.startRush).toHaveBeenCalledTimes(2)
    await r.onBoard('r1')
    expect(screen.getByLabelText(p.score)).toHaveTextContent('0')
  })

  it('ends when the time is up, and celebrates a new best', async () => {
    vi.mocked(puzzlesApi.startRush).mockResolvedValue(rushRun({ seconds: 1 }))
    vi.mocked(puzzlesApi.finishRush).mockResolvedValue({ score: 0, best: 0, newBest: true, rank: 3 })
    renderRush()
    await userEvent.click(await screen.findByRole('button', { name: new RegExp(`^${p.modes.THREE_MINUTES}`) }))
    expect(await screen.findByText(p.endedTime, undefined, { timeout: 3000 })).toBeInTheDocument()
    await waitFor(() => expect(puzzlesApi.finishRush).toHaveBeenCalledWith(7, []))
    expect(await screen.findByText(p.newBest)).toBeInTheDocument()
  })

  it('survival has no clock', async () => {
    vi.mocked(puzzlesApi.startRush).mockResolvedValue(rushRun({ mode: 'SURVIVAL', seconds: null }))
    const r = renderRush()
    await userEvent.click(await screen.findByRole('button', { name: new RegExp(`^${p.modes.SURVIVAL}`) }))
    expect(puzzlesApi.startRush).toHaveBeenCalledWith('SURVIVAL')
    await r.onBoard('r1')
    expect(screen.queryByRole('timer')).not.toBeInTheDocument()
    expect(screen.getByLabelText(p.lives(3))).toBeInTheDocument()
  })

  it('can be stopped early', async () => {
    vi.mocked(puzzlesApi.startRush).mockResolvedValue(rushRun())
    vi.mocked(puzzlesApi.finishRush).mockResolvedValue({ score: 0, best: 14, newBest: false, rank: 2 })
    const r = renderRush()
    await userEvent.click(await screen.findByRole('button', { name: new RegExp(`^${p.modes.THREE_MINUTES}`) }))
    await r.onBoard('r1')
    await userEvent.click(screen.getByRole('button', { name: p.stop }))
    expect(await screen.findByText(p.endedStopped)).toBeInTheDocument()
    await waitFor(() => expect(puzzlesApi.finishRush).toHaveBeenCalledWith(7, []))
  })

  it('says so when a run can’t start or can’t be saved', async () => {
    vi.mocked(puzzlesApi.startRush).mockRejectedValueOnce(new ApiError(0, 'offline'))
    vi.mocked(puzzlesApi.finishRush).mockRejectedValue(new ApiError(409, 'x', { code: 'puzzle.rush_expired' }))
    const r = renderRush()
    await userEvent.click(await screen.findByRole('button', { name: new RegExp(`^${p.modes.FIVE_MINUTES}`) }))
    expect(await screen.findByText(en.errors.network)).toBeInTheDocument()

    vi.mocked(puzzlesApi.startRush).mockResolvedValue(rushRun({ mode: 'FIVE_MINUTES', seconds: 300 }))
    await userEvent.click(screen.getByRole('button', { name: new RegExp(`^${p.modes.FIVE_MINUTES}`) }))
    await r.onBoard('r1')
    await userEvent.click(screen.getByRole('button', { name: p.stop }))
    expect(await screen.findByText(en.errors.codes['puzzle.rush_expired'] as string)).toBeInTheDocument()
    // The run's score is still shown, and you can go again
    expect(screen.getByRole('button', { name: p.playAgain })).toBeEnabled()
  })
})
