import { act, fireEvent, render, screen, waitFor, within } from '@testing-library/react'
import userEvent from '@testing-library/user-event'
import { beforeEach, describe, expect, it, vi } from 'vitest'
import { en } from '../../i18n/en'
import { I18nProvider } from '../../i18n/I18nProvider'
import { ExploreBoard, type ExploreBoardProps } from './ExploreBoard'

const p = en.play
const v = en.viewer
// After 1. e4 e5: White to move, ply 2
const AFTER_E5 = 'rnbqkbnr/pppp1ppp/8/4p3/4P3/8/PPPP1PPP/RNBQKBNR w KQkq - 0 2'
const AFTER_NF3 = 'rnbqkbnr/pppp1ppp/8/4p3/4P3/5N2/PPPP1PPP/RNBQKB1R b KQkq - 1 2'

async function setup(over: Partial<ExploreBoardProps> = {}) {
  localStorage.setItem('tf-lang', 'en')
  const onClose = vi.fn()
  const props: ExploreBoardProps = { gameId: 9, fen: AFTER_E5, plies: 2, orientation: 'WHITE', onClose, ...over }
  const utils = render(
    <I18nProvider>
      <ExploreBoard {...props} />
    </I18nProvider>,
  )
  const square = (sq: string) => {
    const el = utils.container.querySelector(`[data-square="${sq}"]`)
    if (!el) throw new Error(`no square ${sq}`)
    return el
  }
  await waitFor(() => square('a1'))
  const tap = (...squares: string[]) => {
    for (const sq of squares) act(() => fireEvent.click(square(sq)))
  }
  const pieceOn = (sq: string) => square(sq).querySelector('[data-piece]')?.getAttribute('data-piece') ?? null
  const line = () => screen.getByRole('list', { name: p.exploreLine })
  const rerender = (next: Partial<ExploreBoardProps>) =>
    utils.rerender(
      <I18nProvider>
        <ExploreBoard {...props} {...next} />
      </I18nProvider>,
    )
  return { ...utils, square, tap, pieceOn, line, onClose, rerender }
}

describe('ExploreBoard', () => {
  beforeEach(() => localStorage.clear())

  it('says it is a sandbox, and plays moves for both sides', async () => {
    const r = await setup()
    expect(screen.getByText(p.exploreHint)).toBeInTheDocument()
    expect(within(r.line()).getByText(p.exploreEmpty)).toBeInTheDocument()
    r.tap('g1', 'f3')
    await waitFor(() => expect(r.pieceOn('f3')).toBe('wN'))
    r.tap('b8', 'c6')
    await waitFor(() => expect(r.pieceOn('c6')).toBe('bN'))
    expect(r.line()).toHaveTextContent('2.Nf3Nc6')
    expect(within(r.line()).getByRole('button', { name: 'Nc6' })).toHaveAttribute('aria-current', 'true')
  })

  it('steps back and forward with the buttons, the keys and the moves', async () => {
    const r = await setup()
    r.tap('g1', 'f3')
    r.tap('b8', 'c6')
    await userEvent.click(screen.getByRole('button', { name: v.prev }))
    await waitFor(() => expect(r.pieceOn('b8')).toBe('bN'))
    expect(r.pieceOn('f3')).toBe('wN')
    fireEvent.keyDown(window, { key: 'ArrowLeft' })
    await waitFor(() => expect(r.pieceOn('g1')).toBe('wN'))
    fireEvent.keyDown(window, { key: 'End' })
    await waitFor(() => expect(r.pieceOn('c6')).toBe('bN'))
    await userEvent.click(within(r.line()).getByRole('button', { name: 'Nf3' }))
    await waitFor(() => expect(r.pieceOn('b8')).toBe('bN'))
    await userEvent.click(screen.getByRole('button', { name: v.start }))
    await waitFor(() => expect(r.pieceOn('g1')).toBe('wN'))
    expect(screen.getByRole('button', { name: v.start })).toBeDisabled()
  })

  it('doesn’t move through the line while you type somewhere (the chat)', async () => {
    const r = await setup()
    r.tap('g1', 'f3')
    await waitFor(() => expect(r.pieceOn('f3')).toBe('wN'))
    const input = document.createElement('input')
    document.body.appendChild(input)
    fireEvent.keyDown(input, { key: 'ArrowLeft' })
    expect(r.pieceOn('f3')).toBe('wN')
    input.remove()
  })

  it('keeps the line when you leave and come back, and starts over on request', async () => {
    const first = await setup()
    first.tap('g1', 'f3')
    first.unmount()
    const r = await setup()
    await waitFor(() => expect(r.pieceOn('f3')).toBe('wN'))
    await userEvent.click(screen.getByRole('button', { name: p.exploreReset }))
    await waitFor(() => expect(r.pieceOn('g1')).toBe('wN'))
    expect(localStorage.getItem('tf-explore-9')).toBeNull()
  })

  it('tells you when the game has moved on, and can start from the new position', async () => {
    const r = await setup()
    r.tap('d2', 'd4')
    await waitFor(() => expect(r.pieceOn('d4')).toBe('wP'))
    r.rerender({ fen: AFTER_NF3, plies: 3 })
    expect(screen.getByText(p.exploreMovedOn)).toBeInTheDocument()
    expect(r.pieceOn('d4')).toBe('wP') // still your line until you choose
    await userEvent.click(screen.getByRole('button', { name: p.exploreFromNow }))
    await waitFor(() => expect(r.pieceOn('f3')).toBe('wN'))
    expect(r.pieceOn('d2')).toBe('wP')
    expect(screen.queryByText(p.exploreMovedOn)).not.toBeInTheDocument()
  })

  it('goes back to the game', async () => {
    const r = await setup()
    await userEvent.click(screen.getByRole('button', { name: p.exploreClose }))
    expect(r.onClose).toHaveBeenCalled()
  })
})
