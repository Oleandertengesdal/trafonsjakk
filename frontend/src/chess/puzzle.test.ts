import { describe, expect, it } from 'vitest'
import {
  applyReply,
  puzzleColour,
  retryPuzzle,
  solutionDone,
  solverReducer,
  solverView,
  startPuzzle,
  startSolver,
  tryPuzzleMove,
  type PuzzleState,
  type SolverAction,
  type SolverState,
} from './puzzle'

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

describe('retryPuzzle', () => {
  it('takes back only the wrong move: the same position, your turn again', () => {
    let s = startPuzzle(LONG.fen, LONG.moves)
    s = play(s, 'b4e7').state
    const wrong = tryPuzzleMove(s, 'e7d8')
    expect(wrong.result).toBe('wrong')
    const back = retryPuzzle(wrong.state)
    expect(back.status).toBe('playing')
    expect(back.fen).toBe(s.fen)
    expect(back.next).toBe(s.next)
    expect(back.wrongMove).toBeNull()
    expect(back.hint).toBe('e7e8')
    expect(tryPuzzleMove(back, 'e7e8').result).toBe('correct')
  })

  it('does nothing unless there was a mistake', () => {
    const s = startPuzzle(LONG.fen, LONG.moves)
    expect(retryPuzzle(s)).toBe(s)
  })
})

describe('the solver', () => {
  const run = (s: SolverState, ...actions: SolverAction[]) => actions.reduce(solverReducer, s)
  const move = (uci: string): SolverAction => ({ type: 'move', uci })
  const reply: SolverAction = { type: 'reply' }
  // LONG: your moves are Qxe7, Qe8+ and Bh6+; the opponent answers ...Rf7 and ...Kg7
  const long = () => startSolver(LONG.fen, LONG.moves)
  const afterFirst = () => run(long(), move('b4e7'), reply)

  it('starts with you to find the first move, nothing decided', () => {
    const s = long()
    expect(s.phase).toBe('playing')
    expect(s.colour).toBe('WHITE')
    expect(s.verdict).toBeNull()
    expect(solverView(s)).toMatchObject({ lastMove: 'e8e7', movable: true, badge: null, marks: {} })
  })

  it('a right move gets a ✓ and waits for the reply, which then gives you the move again', () => {
    const s = run(long(), move('b4e7'))
    expect(s.phase).toBe('playing')
    expect(s.found).toBe(1)
    expect(s.board.reply).toBe('f8f7')
    expect(solverView(s)).toMatchObject({ lastMove: 'b4e7', movable: false, badge: { square: 'e7', kind: 'right' }, marks: { e7: 'right' } })
    const after = solverReducer(s, reply)
    expect(after.board.lastMove).toBe('f8f7')
    expect(solverView(after)).toMatchObject({ movable: true, badge: null })
    expect(s.verdict).toBeNull()
  })

  it('a wrong move is shown played and marked, and decides the verdict', () => {
    const s = run(afterFirst(), move('e7d8'))
    expect(s.phase).toBe('mistake')
    expect(s.verdict).toBe('missed')
    expect(s.mistakes).toBe(1)
    const view = solverView(s)
    expect(view.movable).toBe(false)
    expect(view.lastMove).toBe('e7d8')
    expect(view.badge).toEqual({ square: 'd8', kind: 'wrong' })
    expect(view.marks).toEqual({ e7: 'wrong', d8: 'wrong' })
    // The queen is on d8 in the position shown
    expect(view.fen.startsWith('b2Q2k1/')).toBe(true)
    // No moves until you try again
    expect(solverReducer(s, move('e7e8'))).toBe(s)
  })

  it('try again goes back to just before the mistake: your earlier moves and the replies stay', () => {
    const before = afterFirst()
    const s = run(before, move('e7d8'), { type: 'retry' })
    expect(s.phase).toBe('playing')
    expect(s.board.fen).toBe(before.board.fen)
    expect(s.board.lastMove).toBe('f8f7')
    expect(s.found).toBe(1)
    expect(solverView(s).movable).toBe(true)
    const solved = run(s, move('e7e8'), reply, move('f4h6'))
    expect(solved.phase).toBe('solved')
    // Solving after a mistake doesn't change what counted
    expect(solved.verdict).toBe('missed')
  })

  it('takes any number of retries, each from the same position', () => {
    const before = afterFirst()
    let s = before
    for (const wrong of ['e7d8', 'e7d7', 'e2c4']) {
      s = run(s, move(wrong))
      expect(s.phase).toBe('mistake')
      s = run(s, { type: 'retry' })
      expect(s.board.fen).toBe(before.board.fen)
    }
    expect(s.mistakes).toBe(3)
    expect(s.verdict).toBe('missed')
  })

  it('a clean solve is the verdict solved', () => {
    const s = run(long(), move('b4e7'), reply, move('e7e8'), reply, move('f4h6'))
    expect(s.phase).toBe('solved')
    expect(s.verdict).toBe('solved')
    expect(solverView(s)).toMatchObject({ badge: { square: 'h6', kind: 'right' }, movable: false })
  })

  it('a hint marks the piece, a second one its square too; it counts as a miss; a right move clears it', () => {
    let s = run(long(), { type: 'hint' })
    expect(s.hintLevel).toBe(1)
    expect(s.verdict).toBe('missed')
    expect(solverView(s).marks).toEqual({ b4: 'hint' })
    s = run(s, { type: 'hint' })
    expect(solverView(s).marks).toEqual({ b4: 'hint', e7: 'hint' })
    expect(run(s, { type: 'hint' })).toBe(s)
    s = run(s, move('b4e7'))
    expect(s.hintLevel).toBe(0)
    s = run(s, reply)
    expect(solverView(s).marks).toEqual({})
  })

  it('no hint while the reply is coming or after a mistake', () => {
    const waiting = run(long(), move('b4e7'))
    expect(run(waiting, { type: 'hint' })).toBe(waiting)
    const wrong = run(long(), move('b4b1'))
    expect(wrong.phase).toBe('mistake')
    expect(run(wrong, { type: 'hint' })).toBe(wrong)
  })

  it('a hint after a mistake doesn’t change the verdict, and a solve after a hint is still a miss', () => {
    const s = run(long(), { type: 'hint' }, move('b4e7'), reply, move('e7e8'), reply, move('f4h6'))
    expect(s.phase).toBe('solved')
    expect(s.verdict).toBe('missed')
  })

  it('shows the solution step by step from where you are, and that is a miss', () => {
    let s = run(afterFirst(), { type: 'showSolution' })
    expect(s.phase).toBe('solution')
    expect(s.verdict).toBe('missed')
    expect(s.solution?.line.map((x) => x.lastMove)).toEqual(['e7e8', 'g8g7', 'f4h6'])
    expect(solverView(s).fen).toBe(afterFirst().board.fen)
    expect(solverView(s).movable).toBe(false)
    s = run(s, { type: 'solutionStep' })
    expect(solverView(s).lastMove).toBe('e7e8')
    expect(solutionDone(s)).toBe(false)
    s = run(s, { type: 'solutionStep' }, { type: 'solutionStep' })
    expect(solutionDone(s)).toBe(true)
    expect(solverView(s)).toMatchObject({ lastMove: 'f4h6', marks: { h6: 'right' } })
    expect(run(s, { type: 'solutionStep' })).toBe(s)
  })

  it('after a mistake the solution starts from before the wrong move', () => {
    const s = run(afterFirst(), move('e7d8'), { type: 'showSolution' })
    expect(s.board.fen).toBe(afterFirst().board.fen)
    expect(s.solution?.line[0].lastMove).toBe('e7e8')
    expect(s.mistakes).toBe(1)
  })

  it('while the reply is coming the solution plays it first', () => {
    const s = run(long(), move('b4e7'), { type: 'showSolution' })
    expect(s.board.reply).toBeNull()
    expect(s.solution?.line[0].lastMove).toBe('e7e8')
  })

  it('plays promotions in the solution', () => {
    // White promotes on b8 in the middle of the line
    let s = startSolver('8/1P4k1/8/8/8/8/6K1/8 b - - 0 1', ['g7h6', 'b7b8q', 'h6g5', 'b8g8'])
    s = run(s, { type: 'showSolution' }, { type: 'solutionStep' })
    expect(solverView(s).fen.startsWith('1Q6/')).toBe(true)
    s = run(s, { type: 'solutionStep' }, { type: 'solutionStep' })
    expect(solverView(s).fen).toBe('6Q1/8/8/6k1/8/8/6K1/8 b - - 2 3')
  })

  it('a promotion in your moves: the right piece is right, another is a mistake you can take back', () => {
    const s = startSolver('8/1P4k1/8/8/8/8/6K1/8 b - - 0 1', ['g7g6', 'b7b8q'])
    const wrong = run(s, move('b7b8n'))
    expect(wrong.phase).toBe('mistake')
    expect(solverView(wrong).fen.startsWith('1N6/')).toBe(true)
    expect(run(wrong, { type: 'retry' }, move('b7b8q')).phase).toBe('solved')
  })

  it('accepts another mate than the line’s', () => {
    const s = startSolver('6k1/5ppp/8/8/8/8/5PPP/R3R1K1 b - - 0 1', ['g8h8', 'e1e8'])
    expect(run(s, move('a1a8'))).toMatchObject({ phase: 'solved', verdict: 'solved' })
  })

  it('ignores illegal moves, and everything once it’s over', () => {
    const s = long()
    expect(run(s, move('a1a8'))).toBe(s)
    const done = run(long(), move('b4e7'), reply, move('e7e8'), reply, move('f4h6'))
    for (const a of [move('a1a2'), { type: 'retry' } as const, { type: 'hint' } as const, { type: 'showSolution' } as const]) {
      expect(run(done, a)).toBe(done)
    }
  })

  it('can start with you to move (your own mistakes)', () => {
    const s = startSolver('6k1/5ppp/8/8/8/8/5PPP/R5K1 w - - 0 1', ['a1a8'], { setup: false })
    expect(s.colour).toBe('WHITE')
    expect(run(s, move('a1a8')).phase).toBe('solved')
  })
})
