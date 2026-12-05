import { describe, expect, it } from 'vitest'
import { finishedWin, GOOD_ENOUGH, numberedMove, parseTypedMove, verdict, winFor } from './judge'

const mistake = { best: { uci: 'g1f3', san: 'Nf3' }, winBefore: 60 }

describe('judging a move', () => {
  it('the engine’s move is right, whatever the score', () => {
    expect(verdict(mistake, 'g1f3', null)).toEqual({ kind: 'right' })
  })

  it('another move is good too when it keeps nearly the same winning chance', () => {
    expect(verdict(mistake, 'e2e4', 60 - GOOD_ENOUGH)).toEqual({ kind: 'good', win: 60 - GOOD_ENOUGH })
    expect(verdict(mistake, 'e2e4', 72)).toEqual({ kind: 'good', win: 72 })
  })

  it('a move that gives away more is wrong; without an engine only the engine’s move counts', () => {
    expect(verdict(mistake, 'e2e4', 60 - GOOD_ENOUGH - 0.5)).toEqual({ kind: 'wrong', win: 60 - GOOD_ENOUGH - 0.5 })
    expect(verdict(mistake, 'e2e4', null)).toEqual({ kind: 'wrong', win: null })
  })

  it('turns the engine’s score (White’s side) into your winning chance', () => {
    expect(winFor('WHITE', { cp: 0 })).toBe(50)
    expect(winFor('WHITE', { mate: 2, by: 'w' })).toBe(100)
    expect(winFor('BLACK', { mate: 2, by: 'w' })).toBe(0)
    expect(winFor('BLACK', { cp: -300 })).toBeGreaterThan(70)
  })

  it('knows a finished position without the engine', () => {
    expect(finishedWin('rnb1kbnr/pppp1ppp/8/4p3/6Pq/5P2/PPPPP2P/RNBQKBNR w KQkq - 1 3')).toBe(100)
    expect(finishedWin('7k/5Q2/6K1/8/8/8/8/8 b - - 0 1')).toBe(50)
    expect(finishedWin('rnbqkbnr/pppppppp/8/8/4P3/8/PPPP1PPP/RNBQKBNR b KQkq - 0 1')).toBeNull()
  })

  it('reads a typed move, in SAN or UCI', () => {
    const start = 'rnbqkbnr/pppppppp/8/8/8/8/PPPPPPPP/RNBQKBNR w KQkq - 0 1'
    expect(parseTypedMove(start, ' Nf3 ')?.uci).toBe('g1f3')
    expect(parseTypedMove(start, 'e2e4')).toEqual({ uci: 'e2e4', fen: 'rnbqkbnr/pppppppp/8/8/4P3/8/PPPP1PPP/RNBQKBNR b KQkq - 0 1' })
    expect(parseTypedMove('8/4P1k1/8/8/8/8/8/4K3 w - - 0 1', 'e7e8n')?.uci).toBe('e7e8n')
    expect(parseTypedMove('8/4P1k1/8/8/8/8/8/4K3 w - - 0 1', 'e8=Q')?.uci).toBe('e7e8q')
    expect(parseTypedMove(start, 'Nf4')).toBeNull()
    expect(parseTypedMove(start, '')).toBeNull()
  })

  it('numbers a move by its ply', () => {
    expect(numberedMove(1, 'e4')).toBe('1. e4')
    expect(numberedMove(46, 'Bxf7')).toBe('23... Bxf7')
  })
})
