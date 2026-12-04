import { describe, expect, it } from 'vitest'
import { applyReply, puzzleColour, startPuzzle, tryPuzzleMove, type PuzzleState } from './puzzle'

// Lichess format: the FEN is before the opponent's move; the first move is theirs, then you answer.

// 00Sz9 from the bundled set: Black to move after White's Nxf2; mate in 2.
const MATE_IN_2 = {
  fen: '1r4k1/p4ppp/4p3/p5n1/4P3/1P1N1PPq/QB3b1P/R5K1 w - - 0 30',
  moves: ['d3f2', 'g5f3', 'g1h1', 'h3h2'],
}

// 00SgB: Black plays Rxe7, White answers Qxe7, then wins more with Qe8+ ... (long, four of your moves)
const LONG = {
  fen: 'b3rrk1/qn2R3/1p3ppp/1P1p4/1Q1PnB2/P3P3/4BPPP/5RK1 b - - 0 28',
  moves: ['e8e7', 'b4e7', 'f8f7', 'e7e8', 'g8g7', 'f4h6'],
}

function play(state: PuzzleState, uci: string) {
  const r = tryPuzzleMove(state, uci)
  return r.result === 'correct' ? { ...r, state: applyReply(r.state) } : r
}

describe('puzzle', () => {
  it('starts after the opponent’s move, with you to move', () => {
    const s = startPuzzle(MATE_IN_2.fen, MATE_IN_2.moves)
    expect(s.status).toBe('playing')
    expect(s.lastMove).toBe('d3f2')
    expect(s.fen).toBe('1r4k1/p4ppp/4p3/p5n1/4P3/1P3PPq/QB3N1P/R5K1 b - - 0 30')
    expect(puzzleColour(s)).toBe('BLACK')
    expect(s.next).toBe(1)
  })

  it('can start without a setup move (your own mistakes: you are to move)', () => {
    const s = startPuzzle(MATE_IN_2.fen, ['d3f2'], { setup: false })
    expect(s.fen).toBe(MATE_IN_2.fen)
    expect(s.lastMove).toBeNull()
    expect(puzzleColour(s)).toBe('WHITE')
  })

  it('plays the line: each right move gets the opponent’s reply, the last one solves it', () => {
    let s = startPuzzle(MATE_IN_2.fen, MATE_IN_2.moves)
    const first = tryPuzzleMove(s, 'g5f3')
    expect(first.result).toBe('correct')
    expect(first.state.reply).toBe('g1h1')
    expect(first.state.lastMove).toBe('g5f3')
    s = applyReply(first.state)
    expect(s.lastMove).toBe('g1h1')
    expect(s.reply).toBeNull()
    expect(puzzleColour(s)).toBe('BLACK')
    const last = tryPuzzleMove(s, 'h3h2')
    expect(last.result).toBe('solved')
    expect(last.state.status).toBe('solved')
    expect(last.state.reply).toBeNull()
  })

  it('fails on a wrong move, and keeps the position before it', () => {
    const s = startPuzzle(MATE_IN_2.fen, MATE_IN_2.moves)
    const r = tryPuzzleMove(s, 'h3h2')
    expect(r.result).toBe('wrong')
    expect(r.state.status).toBe('failed')
    expect(r.state.fen).toBe(s.fen)
    expect(r.state.wrongMove).toBe('h3h2')
    expect(r.state.solution).toEqual(['g5f3', 'g1h1', 'h3h2'])
  })

  it('ignores an illegal move', () => {
    const s = startPuzzle(MATE_IN_2.fen, MATE_IN_2.moves)
    const r = tryPuzzleMove(s, 'a7a3')
    expect(r.result).toBe('illegal')
    expect(r.state).toBe(s)
  })

  it('accepts any move that mates, even if the line has another', () => {
    // White to move: Ra8# and Re8# both mate
    const s = startPuzzle('6k1/5ppp/8/8/8/8/5PPP/R3R1K1 b - - 0 1', ['g8h8', 'e1e8'])
    expect(tryPuzzleMove(s, 'a1a8').result).toBe('solved')
    expect(tryPuzzleMove(s, 'e1e8').result).toBe('solved')
    expect(tryPuzzleMove(s, 'e1e7').result).toBe('wrong')
  })

  it('takes the promotion piece into account, and a queen when none is given', () => {
    const s = startPuzzle('8/1P4k1/8/8/8/8/6K1/8 b - - 0 1', ['g7g6', 'b7b8q'])
    expect(tryPuzzleMove(s, 'b7b8n').result).toBe('wrong')
    expect(tryPuzzleMove(s, 'b7b8').result).toBe('solved')
    expect(tryPuzzleMove(s, 'b7b8q').result).toBe('solved')
  })

  it('does nothing once it’s over', () => {
    const s = startPuzzle(MATE_IN_2.fen, MATE_IN_2.moves)
    const failed = tryPuzzleMove(s, 'h3h2').state
    expect(tryPuzzleMove(failed, 'g5f3').result).toBe('illegal')
  })

  it('knows the move to show as a hint, and the whole solution', () => {
    let s = startPuzzle(LONG.fen, LONG.moves)
    expect(s.hint).toBe('b4e7')
    expect(s.solution).toEqual(['b4e7', 'f8f7', 'e7e8', 'g8g7', 'f4h6'])
    s = play(s, 'b4e7').state
    expect(s.hint).toBe('e7e8')
    expect(s.solution).toEqual(['e7e8', 'g8g7', 'f4h6'])
  })

  it('counts a puzzle where a move is in progress as not finished', () => {
    const s = startPuzzle(LONG.fen, LONG.moves)
    const r = tryPuzzleMove(s, 'b4e7')
    expect(r.state.status).toBe('playing')
  })
})
