import { describe, expect, it } from 'vitest'
import { legalPremove, premovePosition, premoveTargets } from './premove'

const AFTER_E4 = 'rnbqkbnr/pppppppp/8/8/4P3/8/PPPP1PPP/RNBQKBNR b KQkq e3 0 1'

describe('premoveTargets', () => {
  it('shows where a piece could go next move, while it is the opponent’s turn', () => {
    expect([...premoveTargets(AFTER_E4, 'g1')].sort()).toEqual(['e2', 'f3', 'h3'])
    expect([...premoveTargets(AFTER_E4, 'f1')].sort()).toEqual(['a6', 'b5', 'c4', 'd3', 'e2', 'g2'])
  })

  it('lets a pawn aim diagonally, in case something arrives there to take', () => {
    expect([...premoveTargets(AFTER_E4, 'e4')].sort()).toEqual(['d5', 'e5', 'f5'])
    expect([...premoveTargets(AFTER_E4, 'a2')].sort()).toEqual(['a3', 'a4', 'b3'])
  })

  it('lets a piece guard our own: ready to take back there', () => {
    // 1. e4 c5 2. Nf3 d6 3. d4: Black may take on d4
    const d4 = 'rnbqkbnr/pp2pppp/3p4/2p5/3PP3/5N2/PPP2PPP/RNBQKB1R b KQkq d3 0 3'
    expect(premoveTargets(d4, 'f3').has('d4')).toBe(true)
    expect(premoveTargets(d4, 'd1').has('d4')).toBe(true)
    expect(premoveTargets(d4, 'b1').has('d4')).toBe(false)
    // Not over our own piece, and never onto our king
    expect(premoveTargets(d4, 'c1').has('a3')).toBe(false)
    expect(premoveTargets(d4, 'd1').has('e1')).toBe(false)
    // They took: we take back. They didn't: nothing is played
    expect(legalPremove('rnbqkbnr/pp2pppp/3p4/8/3pP3/5N2/PPP2PPP/RNBQKB1R w KQkq - 0 4', 'f3', 'd4')?.uci).toBe('f3d4')
    expect(legalPremove('rnbqkbnr/pp3ppp/3pp3/2p5/3PP3/5N2/PPP2PPP/RNBQKB1R w KQkq - 0 4', 'f3', 'd4')).toBeNull()
  })

  it('works for black too, and gives nothing for an empty square', () => {
    const afterE5 = 'rnbqkbnr/pppp1ppp/8/4p3/4P3/8/PPPP1PPP/RNBQKBNR w KQkq e6 0 2'
    expect(premoveTargets(afterE5, 'g8').has('f6')).toBe(true)
    expect(premoveTargets(afterE5, 'e5').has('d4')).toBe(true)
    expect(premoveTargets(afterE5, 'd4').size).toBe(0)
  })
})

describe('legalPremove', () => {
  const afterE5 = 'rnbqkbnr/pppp1ppp/8/4p3/4P3/8/PPPP1PPP/RNBQKBNR w KQkq e6 0 2'

  it('plays a premove that is still legal', () => {
    expect(legalPremove(afterE5, 'g1', 'f3')).toEqual({
      uci: 'g1f3',
      fenAfter: 'rnbqkbnr/pppp1ppp/8/4p3/4P3/5N2/PPPP1PPP/RNBQKB1R b KQkq - 1 2',
    })
  })

  it('drops one the opponent’s move made illegal', () => {
    expect(legalPremove(afterE5, 'e4', 'e5')).toBeNull()
    expect(legalPremove(afterE5, 'e4', 'f5')).toBeNull()
  })

  it('takes with a pawn when something did arrive', () => {
    const afterD5 = 'rnbqkbnr/ppp1pppp/8/3p4/4P3/8/PPPP1PPP/RNBQKBNR w KQkq d6 0 2'
    expect(legalPremove(afterD5, 'e4', 'd5')?.uci).toBe('e4d5')
  })

  it('promotes to a queen', () => {
    expect(legalPremove('7k/1P6/8/8/8/8/8/4K3 w - - 0 1', 'b7', 'b8')?.uci).toBe('b7b8q')
  })
})

describe('premovePosition', () => {
  it('is the position itself with nothing lined up', () => {
    expect(premovePosition(AFTER_E4, [])).toBe(AFTER_E4)
  })

  it('shows the lined-up moves played, with the opponent still to move', () => {
    expect(
      premovePosition(AFTER_E4, [
        { from: 'g1', to: 'f3' },
        { from: 'f1', to: 'c4' },
      ]),
    ).toBe('rnbqkbnr/pppppppp/8/8/2B1P3/5N2/PPPP1PPP/RNBQK2R b KQkq - 0 1')
  })

  it('lets the next premove start from there: castling once the squares are cleared', () => {
    const ghost = premovePosition(AFTER_E4, [
      { from: 'g1', to: 'f3' },
      { from: 'f1', to: 'c4' },
    ])
    expect(premoveTargets(ghost, 'e1').has('g1')).toBe(true)
    expect(premoveTargets(AFTER_E4, 'e1').has('g1')).toBe(false)
    expect(premovePosition(ghost, [{ from: 'e1', to: 'g1' }])).toBe('rnbqkbnr/pppppppp/8/8/2B1P3/5N2/PPPP1PPP/RNBQ1RK1 b kq - 0 1')
  })

  it('moves a piece again that an earlier premove moved', () => {
    expect(
      premovePosition(AFTER_E4, [
        { from: 'g1', to: 'f3' },
        { from: 'f3', to: 'g5' },
      ]),
    ).toBe('rnbqkbnr/pppppppp/8/6N1/4P3/8/PPPP1PPP/RNBQKB1R b KQkq - 0 1')
  })

  it('makes a pawn on the last rank a queen, and takes what is on the square', () => {
    expect(premovePosition('1r5k/P7/8/8/8/8/8/4K3 b - - 0 1', [{ from: 'a7', to: 'b8' }])).toBe('1Q5k/8/8/8/8/8/8/4K3 b - - 0 1')
    expect(premovePosition('4k3/8/8/8/8/8/p7/4K3 w - - 0 1', [{ from: 'a2', to: 'a1' }])).toBe('4k3/8/8/8/8/8/8/q3K3 w - - 0 1')
  })

  it('ignores a premove from an empty square', () => {
    expect(premovePosition(AFTER_E4, [{ from: 'e3', to: 'e4' }])).toBe(AFTER_E4.replace('e3', '-'))
  })
})
