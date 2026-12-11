// Turns engine evaluations of every position in a game into a review: who was better when, which moves
// were mistakes and by how much, what was better, and an accuracy per player. Pure functions; the engine
// itself lives in engine.ts.
import { Chess, type PieceSymbol } from 'chess.js'
import { bookPlies, classifyMove, MOVE_CLASSES, type MoveClass } from './classify'
import type { OpeningBook } from './explorer'
import { positionKey as openingKey } from './openingKey'

/**
 * An evaluation from White's point of view. `cp` is centipawns (+ is good for White). A mate is `mate`
 * moves away (0 = the game is over) for the side in `by`.
 */
export type Score = { cp: number } | { mate: number; by: 'w' | 'b' }

/**
 * The engine's view of one position: the score and the best move (UCI, e.g. "e2e4"), null when the game is
 * over. `second` is the score of the engine's second-best move (MultiPV 2), for "only move": null when there is
 * only one legal move, missing in reviews made before it was asked for.
 */
export interface PositionEval {
  score: Score
  best: string | null
  second?: Score | null
}

export type Judgement = 'blunder' | 'mistake' | 'inaccuracy'

export interface MoveReview {
  /** 1 for White's first move. */
  ply: number
  side: 'w' | 'b'
  san: string
  /** The move as UCI ("e2e4", "e7e8q"). */
  uci: string
  /** Win chance (0–100) for the side that moved, before and after the move. */
  winBefore: number
  winAfter: number
  judgement: Judgement | null
  /** The engine's choice in the position before the move, as SAN; null if the move played was it. */
  bestSan: string | null
  /** The engine's choice in the position before the move, as UCI, even when it was played; null when not analysed. */
  bestUci: string | null
  /**
   * The move's class (chess/classify.ts): brilliant, only move, best, … blunder, miss, forced. Null when not
   * analysed. The bad ones agree with `judgement`, except that a miss is a judged move with a reason.
   */
  kind: MoveClass | null
  /** Win chance for the mover with the engine's second-best move; null when unknown. */
  winSecond: number | null
  /** Brilliant: the piece offered. */
  sacrifice: PieceSymbol | null
  /** A bad move: the piece the opponent's best reply wins. */
  hangs: PieceSymbol | null
  /** A book move: the opening's name (lichess's list), as far as the game has gone. */
  opening: string | null
  /** Pawns lost by the move (from the mover's side), when no mate is involved. */
  pawnsLost: number | null
  /** The move let the opponent mate in this many moves. */
  allowedMate: number | null
  /** The mover had a mate in this many moves and the move lost it. */
  missedMate: number | null
  /** 0–100, from how much winning chance the move gave away. */
  accuracy: number
  /**
   * False when the position before or after the move has no evaluation (the engine is off for it: fair play).
   * Then nothing is said about the move: no judgement, no better move, and it doesn't count for accuracy.
   */
  analysed: boolean
}

export interface SideSummary {
  /** Moves this side played. */
  moves: number
  accuracy: number
  blunders: number
  mistakes: number
  inaccuracies: number
  /** Moves of each class. */
  classes: Record<MoveClass, number>
}

export interface GameReview {
  moves: MoveReview[]
  white: SideSummary
  black: SideSummary
  /** Positions without an evaluation (fair play). The accuracies then only cover part of the game. */
  withheld: number
}

/** Lichess's thresholds: a move that drops your winning chance by this many percentage points. */
const DROP = { inaccuracy: 10, mistake: 20, blunder: 30 } as const

/** White's chance of winning, 0–100, from a score (the same curve lichess uses). */
export function winPercent(score: Score): number {
  if ('mate' in score) return score.by === 'w' ? 100 : 0
  const cp = Math.max(-1000, Math.min(1000, score.cp))
  return 50 + 50 * (2 / (1 + Math.exp(-0.00368208 * cp)) - 1)
}

/** Accuracy of one move from the drop in winning chance (lichess's formula), 0–100. */
export function moveAccuracy(winBefore: number, winAfter: number): number {
  const drop = Math.max(0, winBefore - winAfter)
  return Math.max(0, Math.min(100, 103.1668 * Math.exp(-0.04354 * drop) - 3.1669 + 1))
}

/**
 * Parses a UCI "info … score cp 31 …" or "score mate -3" line, given whose turn it is, into a Score from
 * White's side. Returns null for lines without a score.
 */
export function scoreFromInfo(line: string, toMove: 'w' | 'b'): Score | null {
  const m = /\bscore (cp|mate) (-?\d+)/.exec(line)
  if (!m) return null
  const n = Number(m[2])
  if (m[1] === 'cp') return { cp: toMove === 'w' ? n : -n }
  const mover = n > 0 ? toMove : toMove === 'w' ? 'b' : 'w'
  return { mate: Math.abs(n), by: mover }
}

/** "+1.3", "−0.4", "0.0", "#3" (White mates), "−#2" (Black mates), "1–0" / "0–1" for a finished mate. */
export function scoreText(score: Score, decimal: (n: number) => string): string {
  if ('mate' in score) {
    if (score.mate === 0) return score.by === 'w' ? '1–0' : '0–1'
    return `${score.by === 'w' ? '' : '−'}#${score.mate}`
  }
  const pawns = Math.round(score.cp / 10) / 10
  return pawns > 0 ? `+${decimal(pawns)}` : pawns < 0 ? `−${decimal(-pawns)}` : decimal(0)
}

/** Every position of a game (FEN), from the start (or `start`) to after the last move, and whose turn it is in each. */
export function positions(sans: string[], start?: string): { fen: string; toMove: 'w' | 'b'; over: 'checkmate' | 'draw' | null }[] {
  const chess = start ? new Chess(start) : new Chess()
  const out = [describe(chess)]
  for (const san of sans) {
    chess.move(san)
    out.push(describe(chess))
  }
  return out
}

function describe(chess: Chess) {
  const over = chess.isCheckmate() ? ('checkmate' as const) : chess.isDraw() || chess.isStalemate() ? ('draw' as const) : null
  return { fen: chess.fen(), toMove: chess.turn(), over }
}

/** The position after playing `sans` from `fen` (which must all be legal), like an entry of positions(). */
export function playFrom(fen: string, sans: string[]): { fen: string; toMove: 'w' | 'b'; over: 'checkmate' | 'draw' | null } {
  const chess = new Chess(fen)
  for (const san of sans) chess.move(san)
  return describe(chess)
}

/** The score of a finished position, without asking the engine. */
export function terminalScore(p: { toMove: 'w' | 'b'; over: 'checkmate' | 'draw' | null }): Score | null {
  if (p.over === 'checkmate') return { mate: 0, by: p.toMove === 'w' ? 'b' : 'w' }
  if (p.over === 'draw') return { cp: 0 }
  return null
}

/** "e7e8q" → SAN in the position `fen`, or null if it isn't a legal move there. */
export function uciToSan(fen: string, uci: string): string | null {
  try {
    const chess = new Chess(fen)
    const move = chess.move({ from: uci.slice(0, 2), to: uci.slice(2, 4), promotion: uci.length > 4 ? uci[4] : undefined })
    return move.san
  } catch {
    return null
  }
}

/** One of the engine's best continuations while it searches a position (live analysis). */
export interface EngineLine {
  /** 1 for the engine's first choice, 2 for the second, … */
  rank: number
  depth: number
  score: Score
  /** The moves, as UCI ("e2e4"). */
  pv: string[]
}

/**
 * Parses a UCI "info depth 18 … multipv 2 score cp 31 … pv e2e4 e7e5" line into an EngineLine, given
 * whose turn it is. Returns null for anything else, including bounds (not a real score yet).
 */
export function parseInfoLine(line: string, toMove: 'w' | 'b'): EngineLine | null {
  if (!line.startsWith('info ') || / (upper|lower)bound\b/.test(line)) return null
  const pvAt = line.indexOf(' pv ')
  const depth = /\bdepth (\d+)/.exec(line)
  const score = scoreFromInfo(line, toMove)
  if (pvAt < 0 || !depth || !score) return null
  const rank = /\bmultipv (\d+)/.exec(line)
  const pv = line.slice(pvAt + 4).trim().split(/\s+/).filter((m) => /^[a-h][1-8][a-h][1-8][qrbn]?$/.test(m))
  return pv.length ? { rank: rank ? Number(rank[1]) : 1, depth: Number(depth[1]), score, pv } : null
}

/** A line of UCI moves from `fen` as SAN, stopping at `max` moves or at the first move that isn't legal. */
export function pvToSan(fen: string, pv: string[], max = 10): string[] {
  const out: string[] = []
  try {
    const chess = new Chess(fen)
    for (const uci of pv.slice(0, max)) {
      const move = chess.move({ from: uci.slice(0, 2), to: uci.slice(2, 4), promotion: uci.length > 4 ? uci[4] : undefined })
      out.push(move.san)
    }
  } catch {
    // An illegal move (a stale line for another position): keep what was legal
  }
  return out
}

/**
 * Moves played after `afterPly` half-moves, numbered the usual way: "14... Nf6 15. Bg5 h6". `first` is the
 * first move with its number, `rest` the others.
 */
export function numberedLine(sans: string[], afterPly: number): { first: string; rest: string } {
  const parts = sans.map((san, i) => {
    const ply = afterPly + i + 1
    const n = Math.ceil(ply / 2)
    if (ply % 2 === 1) return `${n}. ${san}`
    return i === 0 ? `${n}... ${san}` : san
  })
  return { first: parts[0] ?? '', rest: parts.slice(1).join(' ') }
}

/** How a review is made: from the start of a game or a given position, and with an opening book for book moves. */
export interface ReviewOptions {
  /** Position the moves start from (FEN); the usual start by default. */
  start?: string
  /** Opening names by position (chess/openings.json); without it no move is a book move. */
  book?: OpeningBook | null
}

/**
 * Reviews a game from evaluations of all its positions (`evals[i]` is the position after `i` moves). A null
 * evaluation (a position the engine is off for) leaves the moves into and out of it unjudged and unclassified.
 */
export function reviewGame(sans: string[], evals: readonly (PositionEval | null)[], { start, book }: ReviewOptions = {}): GameReview {
  const pos = positions(sans, start)
  const named = (fen: string) => !!book && openingKey(fen) in book
  const bookEnd = book && !start ? bookPlies(pos.map((p) => p.fen), named) : 0
  let opening: string | null = null
  let inBook = true
  const moves: MoveReview[] = []
  const played = pos.slice(0, -1).map((p, i) => new Chess(p.fen).move(sans[i]))
  for (let ply = 1; ply <= sans.length; ply++) {
    const side = pos[ply - 1].toMove
    const move = played[ply - 1]
    const uci = move.from + move.to + (move.promotion ?? '')
    const beforeEval = evals[ply - 1]
    const afterEval = evals[ply]
    if (book && named(pos[ply].fen)) opening = book[openingKey(pos[ply].fen)][1]
    if (!beforeEval || !afterEval) {
      inBook = false
      moves.push({
        ply,
        side,
        san: sans[ply - 1],
        uci,
        winBefore: 50,
        winAfter: 50,
        judgement: null,
        bestSan: null,
        bestUci: null,
        kind: null,
        winSecond: null,
        sacrifice: null,
        hangs: null,
        opening: null,
        pawnsLost: null,
        allowedMate: null,
        missedMate: null,
        accuracy: 100,
        analysed: false,
      })
      continue
    }
    const before = beforeEval.score
    const after = afterEval.score
    const forSide = (w: number) => (side === 'w' ? w : 100 - w)
    const winBefore = forSide(winPercent(before))
    const winAfter = forSide(winPercent(after))
    const winSecond = beforeEval.second ? forSide(winPercent(beforeEval.second)) : null
    const drop = winBefore - winAfter

    const bestUci = beforeEval.best
    const isBest = bestUci !== null && bestUci === uci
    const bestSan = !isBest && bestUci ? uciToSan(pos[ply - 1].fen, bestUci) : null

    const mateFor = (s: Score, who: 'w' | 'b') => ('mate' in s && s.by === who ? s.mate : null)
    const other = side === 'w' ? 'b' : 'w'
    const allowedMate = mateFor(before, other) === null && mateFor(after, other) !== null && mateFor(after, other)! > 0 ? mateFor(after, other) : null
    const hadMate = mateFor(before, side)
    const missedMate = hadMate !== null && hadMate > 0 && mateFor(after, side) === null ? hadMate : null

    let judgement: Judgement | null = null
    if (!isBest) {
      if (drop >= DROP.blunder) judgement = 'blunder'
      else if (drop >= DROP.mistake) judgement = 'mistake'
      else if (drop >= DROP.inaccuracy) judgement = 'inaccuracy'
      // Throwing away a forced mate is at least a mistake, unless the position is still easily won
      if (missedMate !== null && winAfter < 90 && judgement !== 'blunder') judgement = 'mistake'
      if (allowedMate !== null) judgement = 'blunder'
    }

    const pawnsLost =
      'cp' in before && 'cp' in after ? Math.max(0, ((side === 'w' ? 1 : -1) * (before.cp - after.cp)) / 100) : null

    const last = moves[ply - 2]
    const lastMove = ply > 1 ? played[ply - 2] : null
    const c = classifyMove({
      fen: pos[ply - 1].fen,
      san: sans[ply - 1],
      isBest,
      winBefore,
      winAfter,
      winSecond,
      judgement,
      mateBefore: hadMate,
      mateAfter: mateFor(after, side),
      matedBefore: mateFor(before, other),
      matedAfter: mateFor(after, other),
      missedMate,
      reply: afterEval.best,
      inBook: inBook && ply <= bookEnd,
      prev: last?.analysed ? { kind: last.kind, winBefore: last.winBefore, winAfter: last.winAfter } : null,
      lastMove: lastMove ? { to: lastMove.to, captured: !!lastMove.captured } : null,
      following: sans.slice(ply, ply + 4),
    })
    if (c.kind !== 'book') inBook = false

    moves.push({
      ply,
      side,
      san: sans[ply - 1],
      uci,
      winBefore,
      winAfter,
      judgement,
      bestSan,
      bestUci,
      kind: c.kind,
      winSecond,
      sacrifice: c.sacrifice,
      hangs: c.hangs,
      opening: c.kind === 'book' ? opening : null,
      pawnsLost,
      allowedMate,
      missedMate,
      accuracy: moveAccuracy(winBefore, winAfter),
      analysed: true,
    })
  }
  const all = evals.slice(0, sans.length + 1)
  const weights = moveWeights(all.map((e) => (e ? winPercent(e.score) : 50)))
  const withheld = all.filter((e) => !e).length
  return { moves, white: summary(moves, 'w', weights), black: summary(moves, 'b', weights), withheld }
}

function summary(moves: MoveReview[], side: 'w' | 'b', weights: number[]): SideSummary {
  const mine = moves.filter((m) => m.side === side && m.analysed)
  const count = (j: Judgement) => mine.filter((m) => m.judgement === j).length
  return {
    moves: mine.length,
    accuracy: playerAccuracy(
      mine.map((m) => m.accuracy),
      mine.map((m) => weights[m.ply - 1]),
    ),
    blunders: count('blunder'),
    mistakes: count('mistake'),
    inaccuracies: count('inaccuracy'),
    classes: Object.fromEntries(MOVE_CLASSES.map((k) => [k, mine.filter((m) => m.kind === k).length])) as Record<MoveClass, number>,
  }
}

/**
 * How much each move counts towards a player's accuracy (lichess's game accuracy): the spread (standard
 * deviation, 0.5–12) of White's winning chance in a window of positions around the move. Moves made while
 * the game swings count for more than moves in a quiet or already decided position, so a long, easy, won
 * endgame doesn't inflate the score. `win` is White's winning chance in every position, start included.
 */
export function moveWeights(win: number[]): number[] {
  const moves = win.length - 1
  if (moves < 1) return []
  const size = Math.max(2, Math.min(8, Math.floor(moves / 10)))
  const windows: number[][] = []
  for (let i = 0; i < Math.min(size, win.length) - 2; i++) windows.push(win.slice(0, size))
  if (win.length <= size) windows.push(win)
  else for (let i = 0; i + size <= win.length; i++) windows.push(win.slice(i, i + size))
  return windows.slice(0, moves).map((w) => {
    const mean = w.reduce((a, b) => a + b, 0) / w.length
    const sd = Math.sqrt(w.reduce((a, b) => a + (b - mean) ** 2, 0) / w.length)
    return Math.max(0.5, Math.min(12, sd))
  })
}

/**
 * One player's accuracy for the game, as lichess computes it: the average of a weighted mean (weights from
 * `moveWeights`) and a harmonic mean of the move accuracies. The harmonic mean makes a few terrible moves
 * cost more than many good moves make up for. 100 for a player without moves.
 */
export function playerAccuracy(accuracies: number[], weights: number[]): number {
  if (accuracies.length === 0) return 100
  const totalWeight = weights.reduce((a, b) => a + b, 0)
  const weighted = accuracies.reduce((a, x, i) => a + x * weights[i], 0) / totalWeight
  const harmonic = accuracies.length / accuracies.reduce((a, x) => a + 1 / Math.max(1, x), 0)
  return (weighted + harmonic) / 2
}

/**
 * Accuracy → rating: how players who play one game that accurately are usually rated. Measured, not guessed:
 * 864 player-games from 432 rated lichess games (players rated 800–2300, roughly as many at every level),
 * each analysed exactly as this site does it (Stockfish 18 lite, depth 14, lichess's accuracy), then the
 * average rating of the players at each accuracy, smoothed. One game says little about a player (accuracy
 * explains only about a fifth of the differences in rating, and these estimates are typically ±300 off),
 * so the numbers stay near the middle: even a flawless game points to about 1850, not to a grandmaster.
 * Plenty of 1100s have a 95 % game when the opponent collapses early.
 */
const STRENGTH: [accuracy: number, rating: number][] = [
  [50, 1200],
  [60, 1250],
  [65, 1325],
  [70, 1400],
  [75, 1450],
  [80, 1550],
  [85, 1650],
  [90, 1700],
  [95, 1775],
  [100, 1850],
]

/** Fewer moves than this and one slip decides everything: no estimate. */
export const STRENGTH_MIN_MOVES = 10

/**
 * "Played like a 1550": a rough rating for one side's play in one game, from its accuracy, to the nearest
 * 50. Null for short games. With `fitted` (from the group's own analysed games) it's on the group's rating
 * scale instead, and never below or above the lowest and highest rating in that fit.
 */
export function playedLike(
  side: Pick<SideSummary, 'accuracy' | 'moves'>,
  fitted?: { intercept: number | null; slope: number | null; low?: number | null; high?: number | null },
): number | null {
  if (side.moves < STRENGTH_MIN_MOVES) return null
  const a = side.accuracy
  let rating: number
  if (fitted && fitted.intercept !== null && fitted.slope !== null) {
    rating = fitted.intercept + fitted.slope * a
    if (fitted.low != null) rating = Math.max(fitted.low, rating)
    if (fitted.high != null) rating = Math.min(fitted.high, rating)
  } else if (a <= STRENGTH[0][0]) {
    rating = STRENGTH[0][1]
  } else if (a >= STRENGTH[STRENGTH.length - 1][0]) {
    rating = STRENGTH[STRENGTH.length - 1][1]
  } else {
    const i = STRENGTH.findIndex(([acc]) => acc >= a)
    const [a1, r1] = STRENGTH[i - 1]
    const [a2, r2] = STRENGTH[i]
    rating = r1 + ((a - a1) * (r2 - r1)) / (a2 - a1)
  }
  return Math.round(Math.max(400, Math.min(2800, rating)) / 50) * 50
}
