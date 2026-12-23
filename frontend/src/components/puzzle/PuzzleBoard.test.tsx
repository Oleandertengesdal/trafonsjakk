import { act, fireEvent, render, waitFor } from '@testing-library/react'
import { beforeEach, describe, expect, it, vi } from 'vitest'
import { I18nProvider } from '../../i18n/I18nProvider'
import { PuzzleBoard, type PuzzleBoardProps } from './PuzzleBoard'

// Black to move after White's Nxf2: 1... Nf3+ 2. Kh1 Qxh2#
const MATE_IN_2 = {
  fen: '1r4k1/p4ppp/4p3/p5n1/4P3/1P1N1PPq/QB3b1P/R5K1 w - - 0 30',
  moves: ['d3f2', 'g5f3', 'g1h1', 'h3h2'],
}

// The Puzzle Rush board: a puzzle that ends at the first wrong move. (The trainer's retries, hints and
// solution are tested with the page, in PuzzlesPage.test.tsx.)
async function setup(over: Partial<PuzzleBoardProps> = {}) {
  const onResult = vi.fn()
  const utils = render(<PuzzleBoard {...MATE_IN_2} replyMs={10} onResult={onResult} {...over} />, { wrapper: I18nProvider })
  const square = (sq: string) => {
    const el = utils.container.querySelector(`[data-square="${sq}"]`)
    if (!el) throw new Error(`no square ${sq}`)
    return el
  }
  await waitFor(() => square('a1'))
  const tap = (...squares: string[]) => {
    for (const sq of squares) act(() => fireEvent.click(square(sq)))
  }
  const status = () => utils.container.querySelector('[data-puzzle-status]')?.getAttribute('data-puzzle-status')
  const pieceOn = (sq: string) => square(sq).querySelector('[data-piece]')?.getAttribute('data-piece') ?? null
  const badge = () => {
    const el = utils.container.querySelector('[data-badge]')
    return el ? el.getAttribute('data-badge') : null
  }
  return { ...utils, square, tap, status, pieceOn, badge, onResult }
}

describe('PuzzleBoard', () => {
  beforeEach(() => localStorage.clear())

  it('shows the position after the opponent’s move, from your side', async () => {
    const r = await setup()
    expect(r.pieceOn('f2')).toBe('wN')
    expect(r.square('f2').querySelector('[data-last-move]')).not.toBeNull()
    // Black at the bottom: the board starts (top left) at h1
    expect(r.container.querySelector('[data-square]')?.getAttribute('data-square')).toBe('h1')
  })

  it('a right move gets a ✓ until the reply comes; the last one solves it, reported once', async () => {
    const r = await setup({ replyMs: 150 })
    r.tap('g5', 'f3')
    expect(r.badge()).toBe('right')
    expect(r.square('f3').querySelector('[data-mark="right"]')).not.toBeNull()
    await waitFor(() => expect(r.pieceOn('h1')).toBe('wK'))
    expect(r.badge()).toBeNull()
    r.tap('h3', 'h2')
    await waitFor(() => expect(r.status()).toBe('solved'))
    expect(r.onResult).toHaveBeenCalledTimes(1)
    expect(r.onResult).toHaveBeenCalledWith('solved')
    expect(r.square('h2').querySelector('[data-mark="right"]')).not.toBeNull()
    expect(r.badge()).toBe('right')
  })

  it('a wrong move is played, marked with a ✗, and ends the puzzle (no retries in Rush)', async () => {
    const r = await setup()
    r.tap('h3', 'h2')
    await waitFor(() => expect(r.status()).toBe('mistake'))
    expect(r.onResult).toHaveBeenCalledWith('failed')
    expect(r.pieceOn('h2')).toBe('bQ')
    expect(r.pieceOn('h3')).toBeNull()
    expect(r.container.querySelectorAll('[data-mark="wrong"]')).toHaveLength(2)
    expect(r.badge()).toBe('wrong')
    r.tap('g5', 'f3')
    expect(r.pieceOn('g5')).toBe('bN')
    expect(r.onResult).toHaveBeenCalledTimes(1)
  })

  it('can start with you to move (your own mistakes)', async () => {
    const r = await setup({ fen: '6k1/5ppp/8/8/8/8/5PPP/R5K1 w - - 0 1', moves: ['a1a8'], setup: false })
    expect(r.container.querySelector('[data-square]')?.getAttribute('data-square')).toBe('a8')
    r.tap('a1', 'a8')
    await waitFor(() => expect(r.status()).toBe('solved'))
  })
})
