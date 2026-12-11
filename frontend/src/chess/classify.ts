// Move classes for the game review, like the big sites: brilliant, only move, best, excellent, good, book,
// inaccuracy, mistake, blunder, miss and forced. Pure functions on chess.js; analysis.ts (reviewGame) works out
// the numbers from the engine's evaluations and asks classifyMove for the class of each move.
//
// The three bad classes are exactly the review's judgements (lichess's thresholds, analysis.ts), so accuracy,
// the counts saved on the server and "Improve your game" stay the same; "miss" is a mistake, blunder or
// inaccuracy with a reason (it let a gift from the opponent go), and keeps its judgement underneath.
import { Chess, type Move, type PieceSymbol, type Square } from 'chess.js'
import type { Judgement } from './analysis'

export type MoveClass =
  | 'brilliant'
  | 'great'
  | 'best'
  | 'excellent'
  | 'good'
  | 'book'
  | 'inaccuracy'
  | 'mistake'
  | 'blunder'
  | 'miss'
  | 'forced'

/** Every class, best first: the order of the review's summary table. */
export const MOVE_CLASSES: readonly MoveClass[] = [
  'brilliant',
  'great',
  'best',
  'excellent',
  'good',
  'book',
  'inaccuracy',
  'mistake',
  'miss',
  'blunder',
  'forced',
]

/** The classes that are something gone wrong ("Neste feil" jumps between them). */
export const ERROR_CLASSES: readonly MoveClass[] = ['inaccuracy', 'mistake', 'miss', 'blunder']

/** Material in pawns. The king only counts so that capturing towards it is never "cheap". */
export const PIECE_VALUE: Record<PieceSymbol, number> = { p: 1, n: 3, b: 3, r: 5, q: 9, k: 100 }

/**
 * The thresholds, in percentage points of the mover's winning chance (0–100, lichess's curve) unless said
 * otherwise. The bad classes use the review's own thresholds (10 / 20 / 30, analysis.ts), not these.
 */
export const CLASSIFY = {
  /** At most this far below the engine's move still counts as best (two searches never agree exactly). */
  bestDrop: 1,
  /** Excellent: at most this much below the best move. */
  excellentDrop: 2,
  /** Good: anything below an inaccuracy (10 points). */
  goodDrop: 10,
  /** Only move: the second-best move would have cost at least this much… */
  onlyMoveGap: 20,
  /** …and left the mover at most this well off (otherwise the alternatives still win comfortably). */
  onlyMoveAltMax: 70,
  /** Brilliant: a sacrifice of at least this much material (pawns; a pawn or two pawns' worth is not enough)… */
  brilliantSacrifice: 2,
  /** …by the best move or nearly (at most this far below it)… */
  brilliantDrop: 2,
  /** …when the mover wasn't already completely winning without it (with the second-best move)… */
  brilliantAlreadyWon: 90,
  /** …and isn't worse than about equal after it. */
  brilliantMinAfter: 40,
  /** Miss: the move gave back at least this share of what the opponent's mistake had handed over… */
  missShare: 0.5,
  /** …without ending up more than this much worse than before that mistake (then it is just a bad move). */
  missSlack: 10,
  /** Book moves: the opening list names positions, not every move; allow this many unnamed plies in between. */
  bookGap: 2,
} as const

/** Everything classifyMove needs to know about one move, worked out by the review. */
export interface MoveFacts {
  /** The position before the move, and the move. */
  fen: string
  san: string
  /** The move was the engine's first choice. */
  isBest: boolean
  /** The mover's winning chance (0–100) with best play before the move, and after the move played. */
  winBefore: number
  winAfter: number
  /** The mover's winning chance with the engine's second-best move; null when unknown (older reviews). */
  winSecond: number | null
  /** The review's judgement (lichess's thresholds), and the mates it noticed. */
  judgement: Judgement | null
  /** The mover could mate in this many moves before the move / can after it (null: no mate for the mover). */
  mateBefore: number | null
  mateAfter: number | null
  /** The opponent could mate in this many moves before the move / can after it. */
  matedBefore: number | null
  matedAfter: number | null
  missedMate: number | null
  /** The engine's reply to the move (UCI), in the position after it. */
  reply: string | null
  /** In the opening book (see bookPlies). */
  inBook: boolean
  /** The opponent's move just before, seen from the opponent's side; null for the first move or when not analysed. */
  prev: { kind: MoveClass | null; winBefore: number; winAfter: number } | null
  /** Where the opponent's last move went and whether it took something (for recaptures); null for the first move. */
  lastMove: { to: string; captured: boolean } | null
  /** The game's next moves (SAN, up to four), to see whether material given up was won straight back. */
  following: string[]
}

export interface Classification {
  kind: MoveClass
  /** Brilliant: the piece offered. */
  sacrifice: PieceSymbol | null
  /** A bad move: the piece the opponent's best reply wins (by static exchange). */
  hangs: PieceSymbol | null
}

/** The class of one analysed move. */
export function classifyMove(m: MoveFacts): Classification {
  const chess = new Chess(m.fen)
  const legal = chess.moves({ verbose: true })
  const played = chess.move(m.san)
  const after = chess.fen()
  const none = { sacrifice: null, hangs: null }

  if (legal.length === 1) return { kind: 'forced', ...none }
  if (m.inBook && m.judgement === null) return { kind: 'book', ...none }

  if (m.judgement !== null) {
    const hangs = hangingPiece(after, m.reply)
    return { kind: isMiss(m) ? 'miss' : m.judgement, sacrifice: null, hangs }
  }

  const drop = Math.max(0, m.winBefore - m.winAfter)
  const nearBest = m.isBest || drop <= CLASSIFY.bestDrop

  if (nearBest || drop <= CLASSIFY.brilliantDrop) {
    const sacrifice = sacrificed(m, played, after)
    const alternative = m.winSecond ?? m.winBefore
    if (
      sacrifice !== null &&
      alternative < CLASSIFY.brilliantAlreadyWon &&
      m.winAfter >= CLASSIFY.brilliantMinAfter
    ) {
      return { kind: 'brilliant', sacrifice, hangs: null }
    }
  }

  if (nearBest) {
    if (
      m.winSecond !== null &&
      !chess.isCheckmate() &&
      m.winBefore - m.winSecond >= CLASSIFY.onlyMoveGap &&
      m.winSecond <= CLASSIFY.onlyMoveAltMax &&
      !obvious(m, played)
    ) {
      return { kind: 'great', ...none }
    }
    return { kind: mateKind(m) ?? 'best', ...none }
  }
  if (drop <= CLASSIFY.excellentDrop) return { kind: mateKind(m) ?? 'excellent', ...none }
  return { kind: 'good', ...none }
}

/**
 * Mates change the picture where the winning chance can't: a slower mate is still 100 %, a lost forced mate
 * that still leaves an easily won position isn't the best move, and hurrying your own mate isn't either.
 */
function mateKind(m: MoveFacts): MoveClass | null {
  if (m.missedMate !== null) return 'good'
  if (m.mateBefore !== null && m.mateAfter !== null) {
    const slower = m.mateAfter - (m.mateBefore - 1)
    if (slower <= 0) return null
    return slower <= 2 ? 'excellent' : 'good'
  }
  if (m.matedBefore !== null && m.matedAfter !== null && m.matedAfter < m.matedBefore) return 'good'
  return null
}

/**
 * The opponent had just made a mistake, and this move handed most of it back. Only a fresh mistake counts: a move
 * that failed to take an earlier gift (itself a miss) doesn't start another one.
 */
function isMiss(m: MoveFacts): boolean {
  const p = m.prev
  if (!p || (p.kind !== 'mistake' && p.kind !== 'blunder')) return false
  const gift = p.winBefore - p.winAfter
  const before = 100 - p.winBefore // the mover's chance before the opponent's mistake
  const gaveBack = m.winBefore - m.winAfter
  return gaveBack >= CLASSIFY.missShare * gift && m.winAfter >= before - CLASSIFY.missSlack
}

/**
 * Not worth calling an only move even when everything else loses: taking back a piece just taken, or taking
 * material that was simply there for the taking. (Nor is mate: that is simply the best move.)
 */
function obvious(m: MoveFacts, played: Move): boolean {
  if (!played.captured) return false
  if (m.lastMove && m.lastMove.captured && m.lastMove.to === played.to) return true
  return captureGain(new Chess(m.fen), played) >= 1
}

/**
 * The material a move offers: what the opponent can win by capturing (best single capture, by static
 * exchange) after it, less what the move itself took and less what was already hanging before it. Null below
 * the brilliant threshold, or when the game shows it was won straight back (the opponent took, and one of the
 * mover's next two moves restored the balance: a fork trick, not a sacrifice).
 */
function sacrificed(m: MoveFacts, played: Move, after: string): PieceSymbol | null {
  const now = bestCapture(after)
  if (!now) return null
  const took = played.captured ? PIECE_VALUE[played.captured] : 0
  // Already hanging before the move (not given by it); nothing is, for the mover in check
  const already = new Chess(m.fen).inCheck() ? 0 : (bestCapture(flipped(m.fen))?.gain ?? 0)
  const offered = now.gain - took - already
  if (offered < CLASSIFY.brilliantSacrifice) return null
  // Taking it loses as much at once somewhere else (a discovered attack, say): a trick, not a sacrifice
  if (winsBack(after, now.square) >= offered - 1) return null
  if (m.following.length >= 2) {
    try {
      const game = new Chess(after)
      const reply = game.move(m.following[0])
      const start = balance(m.fen, played.color)
      if (reply.captured) {
        for (let i = 1; i < m.following.length; i++) {
          game.move(m.following[i])
          if (i % 2 === 1 && balance(game.fen(), played.color) >= start - 1) return null
        }
      }
    } catch {
      // Not the game's moves after all: judge on what was played so far
    }
  }
  return now.victim
}

/**
 * What the side not to move wins straight back, by its best capture elsewhere, once the side to move has taken on
 * `square` with its cheapest piece.
 */
function winsBack(fen: string, square: Square): number {
  const chess = new Chess(fen)
  let cheapest: Move | null = null
  for (const m of chess.moves({ verbose: true })) {
    if (m.to !== square || !m.captured || m.isEnPassant()) continue
    if (!cheapest || PIECE_VALUE[m.piece] < PIECE_VALUE[cheapest.piece]) cheapest = m
  }
  if (!cheapest) return 0
  chess.move(cheapest)
  let best = 0
  for (const m of chess.moves({ verbose: true })) {
    if (m.to === square || !m.captured || m.isEnPassant()) continue
    best = Math.max(best, captureGain(chess, m))
  }
  return best
}

/** After a bad move: the piece the opponent's best reply wins, if that reply is a capture that wins material. */
function hangingPiece(after: string, reply: string | null): PieceSymbol | null {
  if (!reply) return null
  try {
    const chess = new Chess(after)
    const move = chess.moves({ verbose: true }).find((x) => x.from + x.to + (x.promotion ?? '') === reply)
    if (!move?.captured || move.isEnPassant()) return null
    return captureGain(chess, move) >= 1 ? move.captured : null
  } catch {
    return null
  }
}

/** The same position with the other side to move (for "what was already hanging"). */
function flipped(fen: string): string {
  const parts = fen.split(' ')
  parts[1] = parts[1] === 'w' ? 'b' : 'w'
  parts[3] = '-'
  return parts.join(' ')
}

/** The side to move's most profitable capture by static exchange, if any wins material. */
export function bestCapture(fen: string): { gain: number; victim: PieceSymbol; square: Square } | null {
  let chess: Chess
  try {
    chess = new Chess(fen)
  } catch {
    return null
  }
  let best: { gain: number; victim: PieceSymbol; square: Square } | null = null
  for (const move of chess.moves({ verbose: true })) {
    if (!move.captured || move.isEnPassant()) continue
    const gain = captureGain(chess, move)
    if (gain > 0 && (!best || gain > best.gain)) best = { gain, victim: move.captured, square: move.to }
  }
  return best
}

/** What `move` (a capture) wins by static exchange: the piece taken, less what the exchange on that square then costs. */
export function captureGain(chess: Chess, move: Move): number {
  chess.move(move)
  const value = PIECE_VALUE[move.captured!] + promotionGain(move) - exchange(chess, move.to)
  chess.undo()
  return value
}

/** Static exchange on `square` for the side to move: the best it gets by capturing there with its cheapest piece first (≥ 0). */
export function exchange(chess: Chess, square: Square, depth = 0): number {
  if (depth > 12) return 0
  let cheapest: Move | null = null
  for (const m of chess.moves({ verbose: true })) {
    if (m.to !== square || !m.captured || m.isEnPassant()) continue
    if (!cheapest || PIECE_VALUE[m.piece] < PIECE_VALUE[cheapest.piece]) cheapest = m
  }
  if (!cheapest) return 0
  chess.move(cheapest)
  const value = PIECE_VALUE[cheapest.captured!] + promotionGain(cheapest) - exchange(chess, square, depth + 1)
  chess.undo()
  return Math.max(0, value)
}

function promotionGain(m: Move): number {
  return m.promotion ? PIECE_VALUE[m.promotion] - 1 : 0
}

/** `side`'s material minus the opponent's, in pawns. */
export function balance(fen: string, side: 'w' | 'b'): number {
  let total = 0
  for (const ch of fen.split(' ')[0]) {
    const lower = ch.toLowerCase() as PieceSymbol
    if (!(lower in PIECE_VALUE) || lower === 'k') continue
    const white = ch !== lower
    total += (white === (side === 'w') ? 1 : -1) * PIECE_VALUE[lower]
  }
  return total
}

/**
 * How many plies from the start of the game are book moves: positions named in the opening list, allowing
 * `CLASSIFY.bookGap` unnamed positions in between (the list names openings and variations, not every move).
 * Book ends for good at the first position after the gap.
 */
export function bookPlies(fens: readonly string[], named: (fen: string) => boolean): number {
  let last = 0
  for (let ply = 1; ply < fens.length; ply++) {
    if (named(fens[ply])) last = ply
    else if (ply - last > CLASSIFY.bookGap) break
  }
  return last
}
