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
import { attemptResult, daily, LONG, MATE_IN_1, MATE_IN_2, puzzleRating, puzzleStats } from '../test/puzzles'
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

  const buttons = () =>
    within(screen.getByText(p.yourTurn, { exact: false }).closest('section') ?? document.body)
      .queryAllByRole('button')
      .map((b) => b.textContent)

  it('shows your rating and whose move it is; a clean solve is reported once, with the rating change and the puzzle', async () => {
    vi.mocked(puzzlesApi.attempt).mockResolvedValue(attemptResult(true, 1500, 1512))
    const r = renderPage()
    expect(await screen.findByText(p.yourTurn)).toBeInTheDocument()
    expect(screen.getByText(p.find.BLACK)).toBeInTheDocument()
    expect(screen.getByText(p.ratedRule)).toBeInTheDocument()
    expect(await screen.findByLabelText(p.yourRating)).toHaveTextContent('1500')
    await r.ready()
    r.tap('g5', 'f3')
    expect(await screen.findByText(p.good)).toBeInTheDocument()
    expect(screen.getByText(p.findNext.BLACK)).toBeInTheDocument()
    await waitFor(() => expect(r.pieceOn('h1')).toBe('wK'))
    expect(puzzlesApi.attempt).not.toHaveBeenCalled()
    r.tap('h3', 'h2')
    expect(await screen.findByText(p.solved)).toBeInTheDocument()
    expect(screen.getByText(p.solvedClean)).toBeInTheDocument()
    expect(r.container.querySelector('[data-success-check]')).not.toBeNull()

    expect(await screen.findByLabelText(en.rating.change('+12'))).toBeInTheDocument()
    expect(screen.getByLabelText(p.yourRating)).toHaveTextContent('1512')
    expect(puzzlesApi.attempt).toHaveBeenCalledTimes(1)
    expect(puzzlesApi.attempt).toHaveBeenCalledWith('m2', true, expect.any(Number))
    expect(screen.getByText(p.puzzleRating(1620))).toBeInTheDocument()
    // Themes translated, unknown ones made readable
    expect(screen.getByText('Mate in 2')).toBeInTheDocument()
    expect(screen.getByText('Weird new theme')).toBeInTheDocument()
    expect(screen.getByRole('link', { name: p.lichessGame })).toHaveAttribute('href', MATE_IN_2.gameUrl)
    // Analyse the puzzle from where you started, from your side
    expect(screen.getByRole('link', { name: p.analyse })).toHaveAttribute(
      'href',
      'https://lichess.org/analysis/1r4k1/p4ppp/4p3/p5n1/4P3/1P3PPq/QB3N1P/R5K1_b_-_-_0_30?color=black',
    )
    // No trying again once solved
    expect(screen.queryByRole('button', { name: p.retry })).not.toBeInTheDocument()
  })

  it('a wrong move is shown and counts as a miss at once; only Try again and Show solution are offered', async () => {
    vi.mocked(puzzlesApi.attempt).mockResolvedValue(attemptResult(false, 1500, 1489))
    const r = renderPage()
    await r.ready()
    expect(screen.getByRole('button', { name: p.hint })).toBeInTheDocument()
    expect(screen.getByRole('button', { name: p.showSolution })).toBeInTheDocument()
    expect(screen.queryByRole('button', { name: p.next })).not.toBeInTheDocument()
    r.tap('h3', 'h2')
    expect(await screen.findByText(p.notQuite)).toBeInTheDocument()
    expect(screen.getByText(p.onlyThatMove)).toBeInTheDocument()
    // The wrong move is on the board, marked
    expect(r.pieceOn('h2')).toBe('bQ')
    expect(r.container.querySelector('[data-badge="wrong"]')).not.toBeNull()
    expect(await screen.findByLabelText(en.rating.change('−11'))).toBeInTheDocument()
    expect(screen.getByText(p.noLongerRated)).toBeInTheDocument()
    expect(puzzlesApi.attempt).toHaveBeenCalledWith('m2', false, expect.any(Number))
    expect(screen.getByRole('button', { name: p.retry })).toBeInTheDocument()
    expect(screen.getByRole('button', { name: p.showSolution })).toBeInTheDocument()
    expect(screen.queryByRole('button', { name: p.hint })).not.toBeInTheDocument()
    expect(screen.queryByRole('button', { name: p.next })).not.toBeInTheDocument()
  })

  it('Try again takes back only the wrong move: the earlier moves and replies stay, and it isn’t reported again', async () => {
    vi.mocked(puzzlesApi.next).mockResolvedValue(LONG)
    vi.mocked(puzzlesApi.attempt).mockResolvedValue(attemptResult(false, 1500, 1489))
    const r = renderPage()
    await r.ready()
    expect(await screen.findByText(p.find.WHITE)).toBeInTheDocument()
    // 1. Qxe7 Rf7
    r.tap('b4', 'e7')
    await waitFor(() => expect(r.pieceOn('f7')).toBe('bR'))
    // 2. Qd8+? is wrong
    r.tap('e7', 'd8')
    expect(await screen.findByText(p.notQuite)).toBeInTheDocument()
    expect(r.pieceOn('d8')).toBe('wQ')
    await userEvent.click(screen.getByRole('button', { name: p.retry }))
    // Back to just before it: the queen on e7, Black's rook on f7, your turn
    await waitFor(() => expect(r.pieceOn('e7')).toBe('wQ'))
    expect(r.pieceOn('d8')).toBeNull()
    expect(r.pieceOn('f7')).toBe('bR')
    expect(r.pieceOn('b4')).toBeNull()
    expect(r.status()).toBe('playing')
    expect(screen.getByText(p.good)).toBeInTheDocument()
    expect(screen.getByText(p.noLongerRated)).toBeInTheDocument()
    // And on from there: 2. Qe8+ Kg7 3. Bh6+
    r.tap('e7', 'e8')
    await waitFor(() => expect(r.pieceOn('g7')).toBe('bK'))
    r.tap('f4', 'h6')
    expect(await screen.findByText(p.solved)).toBeInTheDocument()
    expect(screen.getByText(p.solvedAfter(1))).toBeInTheDocument()
    expect(puzzlesApi.attempt).toHaveBeenCalledTimes(1)
    expect(puzzlesApi.attempt).toHaveBeenCalledWith('l3', false, expect.any(Number))
  })

  it('takes as many tries as you need, each from the same position; Enter tries again', async () => {
    vi.mocked(puzzlesApi.next).mockResolvedValue(LONG)
    vi.mocked(puzzlesApi.attempt).mockResolvedValue(attemptResult(false, 1500, 1489))
    const r = renderPage()
    await r.ready()
    r.tap('b4', 'e7')
    await waitFor(() => expect(r.pieceOn('f7')).toBe('bR'))
    for (const [from, to] of [['e7', 'd8'], ['e7', 'd7'], ['e2', 'c4']]) {
      r.tap(from, to)
      expect(await screen.findByText(p.notQuite)).toBeInTheDocument()
      fireEvent.keyDown(window, { key: 'Enter' })
      await waitFor(() => expect(r.status()).toBe('playing'))
      expect(r.pieceOn('e7')).toBe('wQ')
      expect(r.pieceOn('f7')).toBe('bR')
    }
    r.tap('e7', 'e8')
    await waitFor(() => expect(r.pieceOn('g7')).toBe('bK'))
    r.tap('f4', 'h6')
    expect(await screen.findByText(p.solvedAfter(3))).toBeInTheDocument()
    expect(puzzlesApi.attempt).toHaveBeenCalledTimes(1)
  })

  it('a hint marks the piece, a second one the square; it counts as a miss at once, and only once', async () => {
    vi.mocked(puzzlesApi.attempt).mockResolvedValue(attemptResult(false, 1500, 1494))
    const r = renderPage()
    await r.ready()
    await userEvent.click(await screen.findByRole('button', { name: p.hint }))
    expect(r.square('g5').querySelector('[data-mark="hint"]')).not.toBeNull()
    expect(r.square('f3').querySelector('[data-mark="hint"]')).toBeNull()
    await waitFor(() => expect(puzzlesApi.attempt).toHaveBeenCalledWith('m2', false, expect.any(Number)))
    expect(screen.getByText(p.noLongerRated)).toBeInTheDocument()
    expect(await screen.findByLabelText(en.rating.change('−6'))).toBeInTheDocument()
    // The H key gives the second step
    fireEvent.keyDown(window, { key: 'h' })
    expect(r.square('f3').querySelector('[data-mark="hint"]')).not.toBeNull()
    expect(screen.getByRole('button', { name: p.hintMore })).toBeDisabled()
    await solveMateIn2(r)
    expect(await screen.findByText(p.solvedWithHint)).toBeInTheDocument()
    expect(puzzlesApi.attempt).toHaveBeenCalledTimes(1)
  })

  it('Show solution plays the line on the board, counts as a miss, and then offers Next', async () => {
    vi.mocked(puzzlesApi.attempt).mockResolvedValue(attemptResult(false, 1500, 1490))
    const r = renderPage()
    await r.ready()
    await userEvent.click(await screen.findByRole('button', { name: p.showSolution }))
    expect(await screen.findByText(p.solutionTitle)).toBeInTheDocument()
    expect(screen.getByText(p.solutionPlaying)).toBeInTheDocument()
    expect(puzzlesApi.attempt).toHaveBeenCalledWith('m2', false, expect.any(Number))
    await waitFor(() => expect(r.pieceOn('f3')).toBe('bN'), { timeout: 3000 })
    await waitFor(() => expect(r.pieceOn('h2')).toBe('bQ'), { timeout: 3000 })
    expect(await screen.findByText(p.solutionShown)).toBeInTheDocument()
    expect(screen.getByRole('button', { name: p.next })).toBeInTheDocument()
    expect(screen.queryByRole('button', { name: p.showSolution })).not.toBeInTheDocument()
    expect(puzzlesApi.attempt).toHaveBeenCalledTimes(1)
  })

  it('after a mistake, the solution starts from before the wrong move, and isn’t reported again', async () => {
    vi.mocked(puzzlesApi.attempt).mockResolvedValue(attemptResult(false, 1500, 1489))
    const r = renderPage()
    await r.ready()
    r.tap('h3', 'h2')
    await screen.findByText(p.notQuite)
    await userEvent.click(screen.getByRole('button', { name: p.showSolution }))
    // The wrong move is taken back first
    await waitFor(() => expect(r.pieceOn('h3')).toBe('bQ'))
    await waitFor(() => expect(r.pieceOn('f3')).toBe('bN'), { timeout: 3000 })
    await waitFor(() => expect(r.pieceOn('h2')).toBe('bQ'), { timeout: 3000 })
    expect(puzzlesApi.attempt).toHaveBeenCalledTimes(1)
  })

  it('goes to the next puzzle with the button, Enter or the right arrow', async () => {
    vi.mocked(puzzlesApi.attempt).mockResolvedValue(attemptResult(true, 1500, 1510))
    vi.mocked(puzzlesApi.next)
      .mockResolvedValueOnce(MATE_IN_2)
      .mockResolvedValueOnce(MATE_IN_1)
      .mockResolvedValueOnce({ ...MATE_IN_1, id: 'm1b' })
      .mockResolvedValue({ ...MATE_IN_2, id: 'm2b' })
    const r = renderPage()
    await solveMateIn2(r)
    await userEvent.click(await screen.findByRole('button', { name: p.next }))
    expect(await screen.findByText(p.find.WHITE)).toBeInTheDocument()
    await r.ready()
    // White at the bottom now
    await waitFor(() => expect(r.container.querySelector('[data-square]')?.getAttribute('data-square')).toBe('a8'))
    r.tap('a1', 'a8')
    await screen.findByText(p.solved)
    await waitFor(() => expect(puzzlesApi.attempt).toHaveBeenCalledTimes(2))
    fireEvent.keyDown(window, { key: 'Enter' })
    await waitFor(() => expect(puzzlesApi.next).toHaveBeenCalledTimes(3))
    await waitFor(() => expect(r.pieceOn('a1')).toBe('wR'))
    expect(r.status()).toBe('playing')
    r.tap('a1', 'a8')
    await screen.findByText(p.solved)
    await waitFor(() => expect(puzzlesApi.attempt).toHaveBeenCalledTimes(3))
    fireEvent.keyDown(window, { key: 'ArrowRight' })
    expect(await screen.findByText(p.find.BLACK)).toBeInTheDocument()
    expect(vi.mocked(puzzlesApi.attempt).mock.calls.map((c) => c[0])).toEqual(['m2', 'm1', 'm1b'])
  })

  it('Enter and → do nothing while you are still solving', async () => {
    const r = renderPage()
    await r.ready()
    fireEvent.keyDown(window, { key: 'Enter' })
    fireEvent.keyDown(window, { key: 'ArrowRight' })
    expect(puzzlesApi.next).toHaveBeenCalledTimes(1)
    expect(r.status()).toBe('playing')
    expect(buttons()).toEqual([p.showSolution, p.hint])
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

  it('Next waits for the try to be saved, then goes on by itself', async () => {
    // Asked for sooner, the server would still think this puzzle unplayed and hand it out again
    let save: (r: PuzzleAttemptResult) => void = () => {}
    vi.mocked(puzzlesApi.attempt).mockImplementation(() => new Promise((res) => (save = res)))
    vi.mocked(puzzlesApi.next).mockResolvedValueOnce(MATE_IN_2).mockResolvedValue(MATE_IN_1)
    const r = renderPage()
    await solveMateIn2(r)
    const nextButton = await screen.findByRole('button', { name: p.next })
    // Not disabled: you can ask for it, and it says it's busy
    expect(nextButton).not.toHaveAttribute('aria-disabled')
    fireEvent.keyDown(window, { key: 'Enter' })
    await waitFor(() => expect(screen.getByRole('button', { name: p.next })).toHaveAttribute('aria-busy', 'true'))
    expect(puzzlesApi.next).toHaveBeenCalledTimes(1)
    act(() => save(attemptResult(true, 1500, 1512)))
    expect(await screen.findByText(p.find.WHITE)).toBeInTheDocument()
    expect(puzzlesApi.next).toHaveBeenCalledTimes(2)
  })

  it('says so when the attempt can’t be saved', async () => {
    vi.mocked(puzzlesApi.attempt).mockRejectedValue(new ApiError(404, 'x', { code: 'puzzle.not_found' }))
    const r = renderPage()
    await r.ready()
    r.tap('h3', 'h2')
    expect(await screen.findByText(en.errors.codes['puzzle.not_found'] as string)).toBeInTheDocument()
    // You can still move on
    await userEvent.click(screen.getByRole('button', { name: p.showSolution }))
    await waitFor(() => expect(screen.getByRole('button', { name: p.next })).toBeEnabled(), { timeout: 3000 })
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
