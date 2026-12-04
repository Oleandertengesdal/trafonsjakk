import { act, fireEvent, render, waitFor } from '@testing-library/react'
import { beforeEach, describe, expect, it, vi } from 'vitest'
import { PuzzleBoard, type PuzzleBoardProps } from './PuzzleBoard'

// Black to move after White's Nxf2: 1... Nf3+ 2. Kh1 Qxh2#
const MATE_IN_2 = {
  fen: '1r4k1/p4ppp/4p3/p5n1/4P3/1P1N1PPq/QB3b1P/R5K1 w - - 0 30',
  moves: ['d3f2', 'g5f3', 'g1h1', 'h3h2'],
}

async function setup(over: Partial<PuzzleBoardProps> = {}) {
  const onResult = vi.fn()
  const onChange = vi.fn()
  const utils = render(<PuzzleBoard {...MATE_IN_2} replyMs={10} onResult={onResult} onChange={onChange} {...over} />)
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
  return { ...utils, square, tap, status, pieceOn, onResult, onChange }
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

  it('plays the reply after your right move, and reports the solve once', async () => {
    const r = await setup()
    r.tap('g5', 'f3')
    await waitFor(() => expect(r.pieceOn('h1')).toBe('wK'))
    r.tap('h3', 'h2')
    await waitFor(() => expect(r.status()).toBe('solved'))
    expect(r.onResult).toHaveBeenCalledTimes(1)
    expect(r.onResult).toHaveBeenCalledWith('solved', expect.objectContaining({ status: 'solved' }))
    expect(r.square('h2').querySelector('[data-mark="right"]')).not.toBeNull()
  })

  it('fails on a wrong move and marks it; the board stops taking moves', async () => {
    const r = await setup()
    r.tap('h3', 'h2')
    await waitFor(() => expect(r.status()).toBe('failed'))
    expect(r.onResult).toHaveBeenCalledWith('failed', expect.objectContaining({ wrongMove: 'h3h2' }))
    expect(r.container.querySelectorAll('[data-mark="wrong"]')).toHaveLength(2)
    expect(r.pieceOn('h3')).toBe('bQ')
    r.tap('g5', 'f3')
    expect(r.pieceOn('g5')).toBe('bN')
    expect(r.onResult).toHaveBeenCalledTimes(1)
  })

  it('marks the piece to move as a hint', async () => {
    const r = await setup({ hint: true })
    expect(r.square('g5').querySelector('[data-mark="hint"]')).not.toBeNull()
    expect(r.container.querySelectorAll('[data-mark]')).toHaveLength(1)
  })

  it('plays the solution on the board when asked', async () => {
    const r = await setup()
    r.tap('h3', 'h2')
    await waitFor(() => expect(r.status()).toBe('failed'))
    r.rerender(<PuzzleBoard {...MATE_IN_2} replyMs={10} onResult={r.onResult} showSolution />)
    await waitFor(() => expect(r.pieceOn('f3')).toBe('bN'), { timeout: 3000 })
    await waitFor(() => expect(r.pieceOn('h2')).toBe('bQ'), { timeout: 3000 })
  })

  it('reports each change, so a page can say whose move it is', async () => {
    const r = await setup()
    r.tap('g5', 'f3')
    await waitFor(() => expect(r.onChange).toHaveBeenLastCalledWith(expect.objectContaining({ lastMove: 'g1h1', reply: null })))
  })

  it('can start with you to move (your own mistakes)', async () => {
    const r = await setup({ fen: '6k1/5ppp/8/8/8/8/5PPP/R5K1 w - - 0 1', moves: ['a1a8'], setup: false })
    expect(r.container.querySelector('[data-square]')?.getAttribute('data-square')).toBe('a8')
    r.tap('a1', 'a8')
    await waitFor(() => expect(r.status()).toBe('solved'))
  })
})
