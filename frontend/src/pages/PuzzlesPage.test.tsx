import { QueryClient, QueryClientProvider } from '@tanstack/react-query'
import { act, cleanup, fireEvent, render, screen, waitFor, within } from '@testing-library/react'
import userEvent from '@testing-library/user-event'
import { MemoryRouter, Route, Routes } from 'react-router'
import { beforeEach, describe, expect, it, vi } from 'vitest'
import { ApiError } from '../api/client'
import type { PuzzleAttemptResult } from '../api/types'
import { puzzlesApi } from '../api/endpoints'
import { ToastProvider } from '../components/ui/Toast'
import { en } from '../i18n/en'
import { I18nProvider } from '../i18n/I18nProvider'
import { attemptResult, daily, MATE_IN_1, MATE_IN_2, puzzleRating, puzzleStats } from '../test/puzzles'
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

function renderPage(path = '/puzzles') {
  localStorage.setItem('tf-lang', 'en')
  const client = new QueryClient({ defaultOptions: { queries: { retry: false } } })
  const utils = render(
    <QueryClientProvider client={client}>
      <I18nProvider>
        <ToastProvider>
          <MemoryRouter initialEntries={[path]}>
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
  const status = () => utils.container.querySelector('[data-puzzle-status]')?.getAttribute('data-puzzle-status')
  /** The puzzle is on the board (the board is loaded lazily). */
  const ready = async (sq = 'a1') => waitFor(() => square(sq))
  return { ...utils, square, tap, pieceOn, status, ready, client }
}

/** Plays the mate in 2 to the end: Nf3+, (Kh1), Qxh2#. */
async function solveMateIn2(r: ReturnType<typeof renderPage>) {
  await r.ready()
  r.tap('g5', 'f3')
  await waitFor(() => expect(r.pieceOn('h1')).toBe('wK'))
  r.tap('h3', 'h2')
  await waitFor(() => expect(r.status()).toBe('solved'))
}

describe('PuzzlesPage: the rated trainer', () => {
  beforeEach(() => {
    vi.resetAllMocks()
    vi.spyOn(Element.prototype, 'getBoundingClientRect').mockReturnValue({
      x: 0, y: 0, top: 0, left: 0, bottom: 40, right: 40, width: 40, height: 40, toJSON: () => ({}),
    } as DOMRect)
    vi.mocked(puzzlesApi.me).mockResolvedValue(puzzleStats())
    vi.mocked(puzzlesApi.themes).mockResolvedValue([
      { theme: 'fork', count: 120 },
      { theme: 'mateIn2', count: 40 },
      { theme: 'weirdNewTheme', count: 3 },
    ])
    vi.mocked(puzzlesApi.next).mockResolvedValue(MATE_IN_2)
  })

  it('shows your rating and whose move it is; a solve is reported once, with the rating change and the puzzle', async () => {
    vi.mocked(puzzlesApi.attempt).mockResolvedValue(attemptResult(true, 1500, 1512))
    const r = renderPage()
    expect(await screen.findByText(p.find.BLACK)).toBeInTheDocument()
    expect(await screen.findByLabelText(p.yourRating)).toHaveTextContent('1500')
    await r.ready()
    r.tap('g5', 'f3')
    expect(await screen.findByText(p.good)).toBeInTheDocument()
    await waitFor(() => expect(r.pieceOn('h1')).toBe('wK'))
    r.tap('h3', 'h2')
    expect(await screen.findByText(p.solved)).toBeInTheDocument()

    expect(await screen.findByLabelText(en.rating.change('+12'))).toBeInTheDocument()
    expect(screen.getByLabelText(p.yourRating)).toHaveTextContent('1512')
    expect(puzzlesApi.attempt).toHaveBeenCalledTimes(1)
    expect(puzzlesApi.attempt).toHaveBeenCalledWith('m2', true, expect.any(Number))
    expect(screen.getByText(p.puzzleRating(1620))).toBeInTheDocument()
    // Themes translated, unknown ones made readable
    expect(screen.getByText('Mate in 2')).toBeInTheDocument()
    expect(screen.getByText('Weird new theme')).toBeInTheDocument()
    expect(screen.getByRole('link', { name: p.lichessGame })).toHaveAttribute('href', MATE_IN_2.gameUrl)
  })

  it('fails on a wrong move, reports it once, and can show the solution', async () => {
    vi.mocked(puzzlesApi.attempt).mockResolvedValue(attemptResult(false, 1500, 1489))
    const r = renderPage()
    await r.ready()
    r.tap('h3', 'h2')
    expect(await screen.findByText(p.wrong)).toBeInTheDocument()
    expect(await screen.findByLabelText(en.rating.change('−11'))).toBeInTheDocument()
    expect(puzzlesApi.attempt).toHaveBeenCalledWith('m2', false, expect.any(Number))

    await userEvent.click(screen.getByRole('button', { name: p.showSolution }))
    await waitFor(() => expect(r.pieceOn('f3')).toBe('bN'), { timeout: 3000 })
    await waitFor(() => expect(r.pieceOn('h2')).toBe('bQ'), { timeout: 3000 })
    expect(puzzlesApi.attempt).toHaveBeenCalledTimes(1)
  })

  it('giving up shows the solution and counts as a miss', async () => {
    vi.mocked(puzzlesApi.attempt).mockResolvedValue(attemptResult(false, 1500, 1490))
    const r = renderPage()
    await r.ready()
    await userEvent.click(await screen.findByRole('button', { name: p.showSolution }))
    expect(await screen.findByText(p.gaveUp)).toBeInTheDocument()
    expect(puzzlesApi.attempt).toHaveBeenCalledWith('m2', false, expect.any(Number))
    await waitFor(() => expect(r.pieceOn('h2')).toBe('bQ'), { timeout: 3000 })
    expect(screen.queryByRole('button', { name: p.showSolution })).not.toBeInTheDocument()
    expect(puzzlesApi.attempt).toHaveBeenCalledTimes(1)
  })

  it('a hint marks the piece, and the puzzle then counts as missed even when solved', async () => {
    vi.mocked(puzzlesApi.attempt).mockResolvedValue(attemptResult(false, 1500, 1494))
    const r = renderPage()
    await r.ready()
    await userEvent.click(await screen.findByRole('button', { name: p.hint }))
    expect(r.square('g5').querySelector('[data-mark="hint"]')).not.toBeNull()
    expect(screen.getByText(p.hintNote)).toBeInTheDocument()
    await solveMateIn2(r)
    expect(await screen.findByText(p.solvedWithHint)).toBeInTheDocument()
    expect(puzzlesApi.attempt).toHaveBeenCalledWith('m2', false, expect.any(Number))
  })

  it('a retry is practice: it is not reported again', async () => {
    vi.mocked(puzzlesApi.attempt).mockResolvedValue(attemptResult(false, 1500, 1489))
    const r = renderPage()
    await r.ready()
    r.tap('h3', 'h2')
    await waitFor(() => expect(puzzlesApi.attempt).toHaveBeenCalledTimes(1))
    await userEvent.click(await screen.findByRole('button', { name: p.retry }))
    await waitFor(() => expect(r.status()).toBe('playing'))
    expect(screen.getByText(p.practice)).toBeInTheDocument()
    await solveMateIn2(r)
    expect(await screen.findByText(p.solved)).toBeInTheDocument()
    expect(puzzlesApi.attempt).toHaveBeenCalledTimes(1)
  })

  it('goes to the next puzzle with the button, Enter or the right arrow', async () => {
    vi.mocked(puzzlesApi.attempt).mockResolvedValue(attemptResult(false, 1500, 1489))
    vi.mocked(puzzlesApi.next)
      .mockResolvedValueOnce(MATE_IN_2)
      .mockResolvedValueOnce(MATE_IN_1)
      .mockResolvedValueOnce({ ...MATE_IN_2, id: 'm2b' })
      .mockResolvedValue({ ...MATE_IN_1, id: 'm1b' })
    const r = renderPage()
    await r.ready()
    // No next before it's over
    expect(screen.queryByRole('button', { name: p.next })).not.toBeInTheDocument()
    r.tap('h3', 'h2')
    await userEvent.click(await screen.findByRole('button', { name: p.next }))
    expect(await screen.findByText(p.find.WHITE)).toBeInTheDocument()
    await r.ready()
    // White at the bottom now
    await waitFor(() => expect(r.container.querySelector('[data-square]')?.getAttribute('data-square')).toBe('a8'))
    r.tap('a1', 'a7')
    await screen.findByText(p.wrong)
    fireEvent.keyDown(window, { key: 'Enter' })
    expect(await screen.findByText(p.find.BLACK)).toBeInTheDocument()
    await r.ready()
    r.tap('h3', 'h2')
    await screen.findByText(p.wrong)
    fireEvent.keyDown(window, { key: 'ArrowRight' })
    expect(await screen.findByText(p.find.WHITE)).toBeInTheDocument()
    await waitFor(() => expect(puzzlesApi.attempt).toHaveBeenCalledTimes(3))
    expect(vi.mocked(puzzlesApi.attempt).mock.calls.map((c) => c[0])).toEqual(['m2', 'm1', 'm2b'])
  })

  it('filters by theme, with the themes translated', async () => {
    const r = renderPage()
    await r.ready()
    const select = await screen.findByRole('combobox', { name: p.theme })
    await waitFor(() => expect(within(select).getByRole('option', { name: 'Fork (120)' })).toBeInTheDocument())
    expect(within(select).getByRole('option', { name: 'Mate in 2 (40)' })).toBeInTheDocument()
    expect(within(select).getByRole('option', { name: 'Weird new theme (3)' })).toBeInTheDocument()
    vi.mocked(puzzlesApi.next).mockResolvedValue(MATE_IN_1)
    await userEvent.selectOptions(select, 'fork')
    await waitFor(() => expect(puzzlesApi.next).toHaveBeenLastCalledWith('fork'))
    expect(await screen.findByText(p.find.WHITE)).toBeInTheDocument()
  })

  it('shows your stats: solved, streak and a provisional mark', async () => {
    vi.mocked(puzzlesApi.me).mockResolvedValue(puzzleStats({ rating: puzzleRating({ provisional: true, attempts: 10, solved: 7, streak: 2, bestStreak: 5 }) }))
    renderPage()
    expect(await screen.findByText(p.solvedOf(7, 10))).toBeInTheDocument()
    expect(screen.getByLabelText(p.yourRating)).toHaveTextContent('1500?')
    expect(screen.getByText(p.historyCaption(3, 1480, 1500))).toBeInTheDocument()
  })

  it('waits for the try to be saved before offering the next puzzle', async () => {
    // Asked for sooner, the server would still think this puzzle unplayed and hand it out again
    let save: (r: PuzzleAttemptResult) => void = () => {}
    vi.mocked(puzzlesApi.attempt).mockImplementation(() => new Promise((res) => (save = res)))
    const r = renderPage()
    await r.ready()
    r.tap('h3', 'h2')
    const nextButton = await screen.findByRole('button', { name: p.next })
    expect(nextButton).toHaveAttribute('aria-disabled', 'true')
    fireEvent.keyDown(window, { key: 'Enter' })
    expect(puzzlesApi.next).toHaveBeenCalledTimes(1)
    act(() => save(attemptResult(false, 1500, 1489)))
    await waitFor(() => expect(screen.getByRole('button', { name: p.next })).not.toHaveAttribute('aria-disabled'))
  })

  it('says so when the attempt can’t be saved', async () => {
    vi.mocked(puzzlesApi.attempt).mockRejectedValue(new ApiError(404, 'x', { code: 'puzzle.not_found' }))
    const r = renderPage()
    await r.ready()
    r.tap('h3', 'h2')
    expect(await screen.findByText(en.errors.codes['puzzle.not_found'] as string)).toBeInTheDocument()
    // You can still move on
    expect(screen.getByRole('button', { name: p.next })).toBeEnabled()
  })

  it('says so when there are no puzzles left', async () => {
    vi.mocked(puzzlesApi.next).mockRejectedValue(new ApiError(404, 'x', { code: 'puzzle.none_left' }))
    renderPage()
    expect(await screen.findByText(en.errors.codes['puzzle.none_left'] as string)).toBeInTheDocument()
  })

  it('has tabs for the daily puzzle, Puzzle Rush and the leaderboard', async () => {
    vi.mocked(puzzlesApi.daily).mockResolvedValue(daily())
    renderPage()
    const tabs = screen.getByRole('navigation', { name: p.tabs.label })
    expect(within(tabs).getByRole('link', { name: p.tabs.train })).toHaveAttribute('aria-current', 'page')
    await userEvent.click(within(tabs).getByRole('link', { name: p.tabs.daily }))
    expect(await screen.findByRole('heading', { name: p.dailyTitle })).toBeInTheDocument()
    expect(within(tabs).getByRole('link', { name: p.tabs.daily })).toHaveAttribute('aria-current', 'page')
  })

  it('names each tab in the browser tab, and leaves a wrong address to the 404 page', async () => {
    renderPage('/puzzles/rush')
    await waitFor(() => expect(document.title.startsWith(`${p.tabs.rush} · ${p.title}`)).toBe(true))
    cleanup()
    renderPage('/puzzles/nothing-here')
    await waitFor(() => expect(document.title.startsWith(en.errorPage.notFound.page.title)).toBe(true))
  })
})
