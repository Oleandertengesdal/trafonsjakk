import { beforeEach, describe, expect, it } from 'vitest'
import { explorePosition, exploreMoves, goTo, loadExploration, playInExploration, saveExploration, startExploration } from './explore'

// After 1. e4 e5: White to move, ply 2
const AFTER_E5 = 'rnbqkbnr/pppp1ppp/8/4p3/4P3/8/PPPP1PPP/RNBQKBNR w KQkq - 0 2'

describe('exploring a position', () => {
  beforeEach(() => localStorage.clear())

  it('starts at the game position with nothing played', () => {
    const e = startExploration(AFTER_E5)
    expect(explorePosition(e)).toEqual({ fen: AFTER_E5, lastMove: null })
    expect(exploreMoves(e, 2)).toEqual([])
  })

  it('plays moves for both sides', () => {
    let e = startExploration(AFTER_E5)
    e = playInExploration(e, 'g1f3')!
    e = playInExploration(e, 'b8c6')!
    expect(e.moves).toEqual(['g1f3', 'b8c6'])
    expect(explorePosition(e)).toEqual({ fen: 'r1bqkbnr/pppp1ppp/2n5/4p3/4P3/5N2/PPPP1PPP/RNBQKB1R w KQkq - 2 3', lastMove: 'b8c6' })
  })

  it('refuses an illegal move', () => {
    const e = startExploration(AFTER_E5)
    expect(playInExploration(e, 'e4e5')).toBeNull()
    expect(playInExploration(e, 'e7e6')).toBeNull() // not Black's turn
  })

  it('numbers the moves on from the game, with the current one marked', () => {
    let e = startExploration(AFTER_E5)
    for (const uci of ['g1f3', 'b8c6', 'f1b5']) e = playInExploration(e, uci)!
    expect(exploreMoves(e, 2)).toEqual([
      { index: 1, label: '2.', san: 'Nf3', current: false },
      { index: 2, label: '2…', san: 'Nc6', current: false },
      { index: 3, label: '3.', san: 'Bb5', current: true },
    ])
    // Black to move at the start: the first move is "1…" style
    const black = startExploration('rnbqkbnr/pppppppp/8/8/4P3/8/PPPP1PPP/RNBQKBNR b KQkq - 0 1')
    expect(exploreMoves(playInExploration(black, 'e7e5')!, 1)[0].label).toBe('1…')
  })

  it('steps back and forward through the line, and back to the start', () => {
    let e = startExploration(AFTER_E5)
    for (const uci of ['g1f3', 'b8c6', 'f1b5']) e = playInExploration(e, uci)!
    e = goTo(e, 1)
    expect(explorePosition(e).lastMove).toBe('g1f3')
    expect(e.moves).toHaveLength(3) // the rest is kept to step forward to
    expect(goTo(e, 5).at).toBe(3)
    expect(goTo(e, -1).at).toBe(0)
    expect(explorePosition(goTo(e, 0)).fen).toBe(AFTER_E5)
  })

  it('follows the line when you play its next move, and branches off when you play another', () => {
    let e = startExploration(AFTER_E5)
    for (const uci of ['g1f3', 'b8c6', 'f1b5']) e = playInExploration(e, uci)!
    const back = goTo(e, 1)
    expect(playInExploration(back, 'b8c6')).toEqual({ ...e, at: 2 })
    const branched = playInExploration(back, 'g8f6')!
    expect(branched.moves).toEqual(['g1f3', 'g8f6'])
    expect(branched.at).toBe(2)
  })

  it('is kept per game, for as long as the game is in that position', () => {
    let e = startExploration(AFTER_E5)
    e = playInExploration(e, 'g1f3')!
    saveExploration(9, e)
    expect(loadExploration(9, AFTER_E5)).toEqual(e)
    expect(loadExploration(10, AFTER_E5)).toEqual(startExploration(AFTER_E5))
    // The game moved on: start again from the new position
    const later = 'rnbqkbnr/pppp1ppp/8/4p3/4P3/5N2/PPPP1PPP/RNBQKB1R b KQkq - 1 2'
    expect(loadExploration(9, later)).toEqual(startExploration(later))
  })

  it('survives a broken or tampered saved line', () => {
    localStorage.setItem('tf-explore-9', '{not json')
    expect(loadExploration(9, AFTER_E5)).toEqual(startExploration(AFTER_E5))
    localStorage.setItem('tf-explore-9', JSON.stringify({ start: AFTER_E5, moves: ['g1f3', 'e4e5'], at: 2 }))
    expect(loadExploration(9, AFTER_E5)).toEqual(startExploration(AFTER_E5))
  })
})
