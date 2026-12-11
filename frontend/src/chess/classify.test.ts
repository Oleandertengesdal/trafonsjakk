import { Chess } from 'chess.js'
import { describe, expect, it } from 'vitest'
import { positions, reviewGame, type PositionEval, type Score } from './analysis'
import { balance, bestCapture, bookPlies, CLASSIFY, exchange, MOVE_CLASSES } from './classify'
import type { OpeningBook } from './explorer'
import { positionKey } from './openingKey'

/** An evaluation: centipawns (White's side) or a mate, the engine's move, and the second-best score. */
function ev(score: number | Score, best: string | null = null, second?: number | Score | null): PositionEval {
  const s = (x: number | Score): Score => (typeof x === 'number' ? { cp: x } : x)
  return second === undefined ? { score: s(score), best } : { score: s(score), best, second: second === null ? null : s(second) }
}
const mate = (n: number, by: 'w' | 'b'): Score => ({ mate: n, by })

/** The review of `sans` from `start`, with the evaluations given for the first positions and 0.0 after. */
function review(sans: string[], evals: (PositionEval | null)[], start?: string, book?: OpeningBook) {
  const all = [...evals]
  while (all.length < sans.length + 1) all.push(ev(0))
  return reviewGame(sans, all, { start, book })
}
const kinds = (sans: string[], evals: (PositionEval | null)[], start?: string) => review(sans, evals, start).moves.map((m) => m.kind)

// Legall de Kermeur – Saint Brie, Paris 1750: 5.Nxe5!! offers the queen, and 6.Bxf7+ and 7.Nd5# follow if it's taken
const LEGAL = ['e4', 'e5', 'Bc4', 'd6', 'Nf3', 'Bg4', 'Nc3', 'g6', 'Nxe5', 'Bxd1', 'Bxf7+', 'Ke7', 'Nd5#']
const BEFORE_LEGAL = positions(LEGAL.slice(0, 8)).at(-1)!.fen

describe('brilliant (!!): a sound sacrifice', () => {
  it('Légal’s queen offer is brilliant: best move, a real sacrifice, not won before, fine after', () => {
    const r = review(LEGAL.slice(8), [ev(250, 'f3e5', 40), ev(260, 'g4d1'), ev(mate(2, 'w'), 'c4f7')], BEFORE_LEGAL)
    expect(r.moves[0].kind).toBe('brilliant')
    expect(r.moves[0].sacrifice).toBe('q')
    expect(r.moves[0].judgement).toBeNull()
  })

  it('…is just the best move when the mover was already completely winning without it', () => {
    const r = review(LEGAL.slice(8), [ev(900, 'f3e5', 800), ev(950, 'g4d1')], BEFORE_LEGAL)
    expect(r.moves[0].kind).toBe('best')
  })

  it('…and not when the position after it is still bad for the mover', () => {
    const r = review(LEGAL.slice(8), [ev(-300, 'f3e5', -350), ev(-300, 'g4d1')], BEFORE_LEGAL)
    expect(r.moves[0].kind).toBe('best')
  })

  it('…and not for a move that loses the game', () => {
    const r = review(LEGAL.slice(8), [ev(100, 'c3d5', 40), ev(-500, 'g4d1')], BEFORE_LEGAL)
    expect(r.moves[0].kind).toBe('blunder')
  })

  it('the fork trick (4...Nxe4 5.Nxe4 d5) wins the piece straight back: not a sacrifice', () => {
    const sans = ['e4', 'e5', 'Nf3', 'Nc6', 'Bc4', 'Nf6', 'Nc3', 'Nxe4', 'Nxe4', 'd5', 'Bd3', 'dxe4', 'Bxe4']
    const start = positions(sans.slice(0, 7)).at(-1)!.fen
    const r = review(sans.slice(7), [ev(-20, 'f6e4', -60), ev(-20, 'c3e4')], start)
    expect(r.moves[0].kind).toBe('best')
    expect(r.moves[0].sacrifice).toBeNull()
  })

  it('a piece that can’t be taken because a discovered attack wins the queen is a trick, not a sacrifice', () => {
    // 1.e4 d5 2.exd5 Qxd5 3.Nc3 Qa5 4.d4 Nf6 5.Nf3 Bf5 6.Bc4 e6 7.Bd2 c6 8.Nd5: …cxd5 Bxa5
    const sans = ['e4', 'd5', 'exd5', 'Qxd5', 'Nc3', 'Qa5', 'd4', 'Nf6', 'Nf3', 'Bf5', 'Bc4', 'e6', 'Bd2', 'c6', 'Nd5', 'Qd8']
    const start = positions(sans.slice(0, 14)).at(-1)!.fen
    const r = review(sans.slice(14), [ev(40, 'c3d5', -20), ev(40, 'a5d8')], start)
    expect(r.moves[0].kind).toBe('best')
  })

  it('a piece that was hanging already, and still is, is no sacrifice', () => {
    // 1.e4 e5 2.Nf3 d6 3.Ng5 h6 4.d3: the knight was attacked by the pawn before the move and still is after it
    const sans = ['e4', 'e5', 'Nf3', 'd6', 'Ng5', 'h6', 'd3']
    const start = positions(sans.slice(0, 6)).at(-1)!.fen
    const r = review(sans.slice(6), [ev(-200, 'd2d3', -250), ev(-200)], start)
    expect(r.moves[0].kind).toBe('best')
  })

  it('a queen given for a rook and a knight that come straight back is no sacrifice', () => {
    expect(balance('4k3/8/8/8/8/8/8/R3K2Q w - - 0 1', 'w')).toBe(14)
    expect(balance('4k3/8/8/8/8/8/8/R3K2Q w - - 0 1', 'b')).toBe(-14)
  })
})

describe('only move (!): the one good move', () => {
  // 1.e4 e5 2.Nf3 Nc6 3.Bc4 Nf6 4.Ng5: 4...d5 is the move that holds (scores made up for the test)
  const sans = ['e4', 'e5', 'Nf3', 'Nc6', 'Bc4', 'Nf6', 'Ng5', 'd5']
  const start = positions(sans.slice(0, 7)).at(-1)!.fen

  it('is the best move when the second-best would have lost a lot', () => {
    const r = review(['d5'], [ev(-10, 'd7d5', 350), ev(-15, 'e4d5')], start)
    expect(r.moves[0].kind).toBe('great')
    expect(r.moves[0].winSecond).toBeLessThan(40)
  })

  it('…not when the second-best move is nearly as good', () => {
    expect(kinds(['d5'], [ev(-10, 'd7d5', 30), ev(-15)], start)).toEqual(['best'])
  })

  it('…not when even the second-best move still wins comfortably', () => {
    expect(kinds(['d5'], [ev(-900, 'd7d5', -300), ev(-900)], start)).toEqual(['best'])
  })

  it('…not without the second-best score (a review saved before it was asked for)', () => {
    expect(kinds(['d5'], [ev(-10, 'd7d5'), ev(-15)], start)).toEqual(['best'])
    expect(kinds(['d5'], [ev(-10, 'd7d5', undefined), ev(-15)], start)).toEqual(['best'])
  })

  it('…and not for a mate: that is simply the best move', () => {
    const start = '6k1/5ppp/8/8/8/8/5PPP/R5K1 w - - 0 1'
    expect(kinds(['Ra8#'], [ev(mate(1, 'w'), 'a1a8', -300), ev(mate(0, 'w'))], start)).toEqual(['best'])
  })

  it('…and not for taking back a piece that was just taken, however bad the rest is', () => {
    const trade = ['e4', 'd5', 'exd5', 'Qxd5']
    const r = review(trade, [ev(30, 'e2e4'), ev(30, 'd7d5'), ev(30, 'e4d5'), ev(30, 'd8d5', 400), ev(30)])
    expect(r.moves[3].winBefore - r.moves[3].winSecond!).toBeGreaterThan(CLASSIFY.onlyMoveGap)
    expect(r.moves.map((m) => m.kind)).toEqual(['best', 'best', 'best', 'best'])
  })

  it('…nor for taking a piece that was simply hanging', () => {
    const grab = ['e4', 'e5', 'Nf3', 'Qh4', 'Nxh4']
    expect(kinds(grab, [ev(30, 'e2e4'), ev(30, 'e7e5'), ev(30, 'g1f3'), ev(30, 'b8c6'), ev(900, 'f3h4', 20), ev(900)])[4]).toBe('best')
  })
})

describe('best, excellent and good: how far below the engine’s move', () => {
  const sans = ['e4', 'e5']
  it('best is the engine’s move, or as good as it', () => {
    expect(kinds(sans, [ev(30, 'e2e4', 20), ev(30, 'g1f3')])[0]).toBe('best')
    expect(kinds(sans, [ev(30, 'd2d4', 20), ev(28, 'g1f3')])[0]).toBe('best')
  })
  it(`excellent is at most ${CLASSIFY.excellentDrop} points of winning chance below it`, () => {
    expect(kinds(sans, [ev(30, 'd2d4', 20), ev(15)])[0]).toBe('excellent')
  })
  it('good is anything short of an inaccuracy', () => {
    expect(kinds(sans, [ev(30, 'd2d4', 20), ev(-30)])[0]).toBe('good')
    expect(kinds(sans, [ev(30, 'd2d4', 20), ev(-60)])[0]).toBe('good')
  })
})

describe('inaccuracy, mistake and blunder: lichess’s thresholds, unchanged', () => {
  const sans = ['e4', 'e5']
  it('drops of 10, 20 and 30 points of winning chance', () => {
    expect(kinds(sans, [ev(30, 'd2d4'), ev(-100)])[0]).toBe('inaccuracy')
    expect(kinds(sans, [ev(30, 'd2d4'), ev(-250)])[0]).toBe('mistake')
    expect(kinds(sans, [ev(30, 'd2d4'), ev(-600)])[0]).toBe('blunder')
  })

  it('names the piece the opponent’s best reply wins', () => {
    const sans = ['e4', 'e5', 'Nf3', 'Qh4']
    const r = review(sans, [ev(30, 'e2e4'), ev(30, 'e7e5'), ev(30, 'g1f3'), ev(30, 'b8c6'), ev(900, 'f3h4')])
    expect(r.moves[3].kind).toBe('blunder')
    expect(r.moves[3].hangs).toBe('q')
    expect(r.moves[3].bestSan).toBe('Nc6')
  })

  it('…but not for a pawn won by an exchange that costs as much', () => {
    // 1.e4 d5 2.d3: the reply 2...dxe4 is met by 3.dxe4, an even trade
    const r = review(['e4', 'd5', 'd3'], [ev(30, 'e2e4'), ev(30, 'e4d5'), ev(30, 'e4d5'), ev(-150, 'd5e4')])
    expect(r.moves[2].hangs).toBeNull()
  })
})

describe('miss: letting the opponent’s mistake go', () => {
  // 2...Qh4?? leaves the queen to 3.Nxh4; 3.d3 lets it go
  const sans = ['e4', 'e5', 'Nf3', 'Qh4', 'd3']
  const evals = [ev(30, 'e2e4'), ev(30, 'e7e5'), ev(30, 'g1f3'), ev(30, 'b8c6'), ev(900, 'f3h4'), ev(40)]

  it('is a bad move that hands back most of what the opponent just gave away', () => {
    const r = review(sans, evals)
    expect(r.moves[3].kind).toBe('blunder')
    expect(r.moves[4].kind).toBe('miss')
    // Underneath it is still a blunder: accuracy and "Improve your game" see the same as before
    expect(r.moves[4].judgement).toBe('blunder')
    expect(r.white.blunders).toBe(1)
    expect(r.white.classes.miss).toBe(1)
    expect(r.white.classes.blunder).toBe(0)
  })

  it('does not chain: failing to take a gift that was itself a miss is just a bad move', () => {
    // 2...Qh4?? 3.d3 (a miss) 3...Qxe4+?: Black had been handed back the queen, but that wasn't a fresh mistake
    const chain = [...sans, 'Qxe4+']
    const r = review(chain, [...evals.slice(0, 5), ev(40, 'b8c6'), ev(400)])
    expect(r.moves[4].kind).toBe('miss')
    expect(r.moves[5].kind).toBe('mistake')
  })

  it('is not a miss when the opponent’s move was fine', () => {
    const r = review(sans, [ev(30, 'e2e4'), ev(30, 'e7e5'), ev(30, 'g1f3'), ev(30, 'd8h4'), ev(30, 'f3h4'), ev(-300)])
    expect(r.moves[4].kind).toBe('mistake')
  })

  it('is just a blunder when the move makes things far worse than before the gift', () => {
    const r = review(sans, [ev(30, 'e2e4'), ev(30, 'e7e5'), ev(30, 'g1f3'), ev(30, 'b8c6'), ev(900, 'f3h4'), ev(-900)])
    expect(r.moves[4].kind).toBe('blunder')
  })
})

describe('forced: the only legal move', () => {
  it('is never judged', () => {
    const start = '7k/8/8/8/8/8/6PP/r5K1 w - - 0 1'
    expect(new Chess(start).moves()).toEqual(['Kf2'])
    expect(kinds(['Kf2'], [ev(-900, 'g1f2', null), ev(-900)], start)).toEqual(['forced'])
  })
})

describe('book: the opening as far as the opening list goes', () => {
  const fens = positions(['e4', 'e5', 'Nf3', 'Nc6', 'Bb5', 'a6', 'Ba4']).map((p) => p.fen)
  // Named: after 1.e4, 2.Nf3, 3.Bb5 and 3...a6 (not every move is named in lichess's list)
  const book: OpeningBook = {
    [positionKey(fens[1])]: ['B00', "King's Pawn Game"],
    [positionKey(fens[3])]: ['C40', "King's Knight Opening"],
    [positionKey(fens[5])]: ['C60', 'Ruy Lopez'],
    [positionKey(fens[6])]: ['C70', 'Ruy Lopez: Morphy Defense'],
  }

  it('counts the plies up to the last named position, allowing short gaps', () => {
    expect(bookPlies(fens, (f) => positionKey(f) in book)).toBe(6)
    expect(bookPlies(fens.slice(0, 2), () => false)).toBe(0)
  })

  it('marks those moves as book, with the opening’s name, and judges the rest', () => {
    const sans = ['e4', 'e5', 'Nf3', 'Nc6', 'Bb5', 'a6', 'Ba4']
    const r = review(sans, [ev(30, 'e2e4'), ev(30), ev(30), ev(30), ev(30), ev(30), ev(30, 'b5a4'), ev(30)], undefined, book)
    expect(r.moves.map((m) => m.kind)).toEqual(['book', 'book', 'book', 'book', 'book', 'book', 'best'])
    expect(r.moves[5].opening).toBe('Ruy Lopez: Morphy Defense')
    expect(r.moves[3].opening).toBe("King's Knight Opening")
    expect(r.white.classes.book).toBe(3)
  })

  it('a bad move ends the book, even inside the named stretch', () => {
    const sans = ['e4', 'e5', 'Nf3', 'Nc6', 'Bb5', 'a6']
    const r = review(sans, [ev(30), ev(30), ev(30), ev(-300, 'b1c3'), ev(-300), ev(-300), ev(-300)], undefined, book)
    expect(r.moves.map((m) => m.kind)).toEqual(['book', 'book', 'mistake', 'best', 'best', 'best'])
  })
})

describe('mates', () => {
  it('allowing a mate is a blunder', () => {
    const r = review(['f3', 'e5', 'g4', 'Qh4#'], [ev(20, 'e2e4'), ev(-50, 'e7e5'), ev(-40, 'b1c3'), ev(mate(1, 'b'), 'd8h4'), ev(mate(0, 'b'))])
    expect(r.moves[2].kind).toBe('blunder')
    expect(r.moves[2].allowedMate).toBe(1)
    expect(r.moves[3].kind).toBe('best')
  })

  it('missing a mate is a mistake while the position is no longer easily won', () => {
    const start = '6k1/5ppp/8/8/8/8/5PPP/R5K1 w - - 0 1' // Ra8# is on
    const r = review(['Kf1'], [ev(mate(1, 'w'), 'a1a8'), ev(300)], start)
    expect(r.moves[0].missedMate).toBe(1)
    expect(r.moves[0].kind).toBe('mistake')
  })

  it('a slower mate is excellent or good, the fastest is best', () => {
    const start = '6k1/5ppp/8/8/8/8/5PPP/R5K1 w - - 0 1'
    expect(kinds(['Ra8#'], [ev(mate(1, 'w'), 'a1a8'), ev(mate(0, 'w'))], start)).toEqual(['best'])
    // Mate in 3 on the board; a move that keeps a mate in 3 (one slower) or mate in 5 (three slower)
    const slow = '6k1/5ppp/8/8/8/8/5PPP/R5K1 w - - 0 1'
    expect(kinds(['h3'], [ev(mate(3, 'w'), 'a1a8'), ev(mate(3, 'w'))], slow)).toEqual(['excellent'])
    expect(kinds(['h3'], [ev(mate(3, 'w'), 'a1a8'), ev(mate(5, 'w'))], slow)).toEqual(['good'])
    expect(kinds(['h3'], [ev(mate(3, 'w'), 'a1a8'), ev(mate(2, 'w'))], slow)).toEqual(['best'])
  })

  it('stalemating the opponent instead of mating is a blunder', () => {
    const start = '7k/8/6K1/8/8/8/8/5Q2 w - - 0 1'
    const sans = ['Qf7']
    expect(positions(sans, start)[1].over).toBe('draw')
    const r = review(sans, [ev(mate(1, 'w'), 'f1f8'), ev(0)], start)
    expect(r.moves[0].kind).toBe('blunder')
  })
})

describe('promotions', () => {
  const start = '8/P7/8/8/8/8/8/k6K w - - 0 1'
  it('queening when it’s best is best; an underpromotion that throws the win away is a blunder', () => {
    expect(kinds(['a8=Q'], [ev(900, 'a7a8q'), ev(900)], start)).toEqual(['best'])
    const r = review(['a8=N'], [ev(900, 'a7a8q'), ev(0)], start)
    expect(r.moves[0].uci).toBe('a7a8n')
    expect(r.moves[0].kind).toBe('blunder')
    expect(r.moves[0].bestSan).toBe('a8=Q+')
  })
})

describe('fair play: no class without an evaluation', () => {
  it('a move into or out of a position the engine is off for gets no class', () => {
    const r = review(['e4', 'e5', 'Nf3'], [ev(30, 'e2e4'), null, ev(30), ev(30)])
    expect(r.moves.map((m) => m.kind)).toEqual([null, null, 'best'])
    expect(r.moves[0].analysed).toBe(false)
    expect(Object.values(r.white.classes).reduce((a, b) => a + b, 0)).toBe(1)
  })
})

describe('static exchange', () => {
  it('counts what a capture wins once the exchange on that square is over', () => {
    // Rook takes a pawn defended by a pawn: loses the exchange
    expect(bestCapture('4k3/8/3p4/4p3/8/8/8/4RK2 w - - 0 1')).toBeNull()
    // A knight defended by nothing
    expect(bestCapture('4k3/8/8/4n3/8/8/8/4RK2 w - - 0 1')).toMatchObject({ gain: 3, victim: 'n', square: 'e5' })
    // Bishop takes a knight defended by a pawn: an even trade (3 − 3), not a win
    expect(bestCapture('4k3/3p4/4n3/8/8/1B6/8/5K2 w - - 0 1')).toBeNull()
    const chess = new Chess('4k3/8/3p4/4p3/8/8/8/4RK2 w - - 0 1')
    expect(exchange(chess, 'e5')).toBe(0)
  })

  it('every class is in the summary order once', () => {
    expect(new Set(MOVE_CLASSES).size).toBe(11)
  })
})
