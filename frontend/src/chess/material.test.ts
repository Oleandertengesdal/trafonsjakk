import { describe, expect, it } from 'vitest'
import { material, moveSound } from './material'

const START = 'rnbqkbnr/pppppppp/8/8/8/8/PPPPPPPP/RNBQKBNR w KQkq - 0 1'

describe('material', () => {
  it('is empty and even at the start', () => {
    expect(material(START)).toEqual({ takenBy: { WHITE: {}, BLACK: {} }, lead: 0 })
  })

  it('lists what each side has taken, and who leads by how much', () => {
    // White has lost a knight and a pawn, Black a rook
    expect(material('rnbqkbn1/pppppppp/8/8/8/8/PPPPPPP1/RNBQKB1R w - - 0 9')).toEqual({ takenBy: { WHITE: { R: 1 }, BLACK: { P: 1, N: 1 } }, lead: 1 })
  })

  it('knows a second queen was a pawn, not that a pawn was taken', () => {
    const m = material('4k3/8/8/8/8/8/PPPPPPP1/QNBQKBNR w - - 0 40')
    expect(m.takenBy.BLACK).toEqual({ R: 1 })
  })
})

describe('moveSound', () => {
  const before = 'rnbqkbnr/ppp1pppp/8/3p4/4P3/8/PPPP1PPP/RNBQKBNR w KQkq d6 0 2'
  const after = 'rnbqkbnr/ppp1pppp/8/3P4/8/8/PPPP1PPP/RNBQKBNR b KQkq - 0 2'
  it('tells a capture and a check from a quiet move', () => {
    expect(moveSound(before, after, false)).toBe('capture')
    expect(moveSound(before, after, true)).toBe('check')
    expect(moveSound(START, START, false)).toBe('move')
  })
})
