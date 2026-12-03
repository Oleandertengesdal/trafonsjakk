import { describe, expect, it } from 'vitest'
import { legalPremove, premoveTargets } from './premove'

const AFTER_E4 = 'rnbqkbnr/pppppppp/8/8/4P3/8/PPPP1PPP/RNBQKBNR b KQkq e3 0 1'

describe('premoveTargets', () => {
  it('shows where a piece could go next move, while it is the opponent’s turn', () => {
    expect([...premoveTargets(AFTER_E4, 'g1')].sort()).toEqual(['e2', 'f3', 'h3'])
    expect([...premoveTargets(AFTER_E4, 'f1')].sort()).toEqual(['a6', 'b5', 'c4', 'd3', 'e2'])
  })

  it('lets a pawn aim diagonally, in case something arrives there to take', () => {
    expect([...premoveTargets(AFTER_E4, 'e4')].sort()).toEqual(['d5', 'e5', 'f5'])
    expect([...premoveTargets(AFTER_E4, 'a2')].sort()).toEqual(['a3', 'a4', 'b3'])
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
