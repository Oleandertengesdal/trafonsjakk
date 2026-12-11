// Real Lichess-format puzzles and API answers for the puzzle page tests.
import type { DailyPuzzle, Puzzle, PuzzleAttemptResult, PuzzleRating, PuzzleStats, RushRun } from '../api/types'

/** Black to move after White's Nxf2: 1... Nf3+ 2. Kh1 Qxh2#. A wrong try: Qxh2+ straight away. */
export const MATE_IN_2: Puzzle = {
  id: 'm2',
  fen: '1r4k1/p4ppp/4p3/p5n1/4P3/1P1N1PPq/QB3b1P/R5K1 w - - 0 30',
  moves: ['d3f2', 'g5f3', 'g1h1', 'h3h2'],
  rating: 1620,
  themes: ['mate', 'mateIn2', 'short', 'weirdNewTheme'],
  gameUrl: 'https://lichess.org/abcdefgh/black#59',
  openingTags: [],
}

/** White to move after ...b6: Ra8# on the back rank. A wrong try: Ra7. */
export const MATE_IN_1: Puzzle = {
  id: 'm1',
  fen: '6k1/1p3ppp/8/8/8/8/5PPP/R5K1 b - - 0 1',
  moves: ['b7b6', 'a1a8'],
  rating: 900,
  themes: ['mate', 'mateIn1', 'backRankMate', 'oneMove'],
  gameUrl: null,
  openingTags: [],
}

/**
 * White to move after ...Rxe7: three moves of yours. 1. Qxe7 Rf7 2. Qe8+ Kg7 3. Bh6+. A wrong second
 * move: Qd8 (e7d8).
 */
export const LONG: Puzzle = {
  id: 'l3',
  fen: 'b3rrk1/qn2R3/1p3ppp/1P1p4/1Q1PnB2/P3P3/4BPPP/5RK1 b - - 0 28',
  moves: ['e8e7', 'b4e7', 'f8f7', 'e7e8', 'g8g7', 'f4h6'],
  rating: 1850,
  themes: ['long', 'crushing'],
  gameUrl: null,
  openingTags: [],
}

export const puzzleRating = (over: Partial<PuzzleRating> = {}): PuzzleRating => ({
  rating: 1500,
  rd: 120,
  provisional: false,
  attempts: 10,
  solved: 7,
  streak: 2,
  bestStreak: 5,
  ...over,
})

export const puzzleStats = (over: Partial<PuzzleStats> = {}): PuzzleStats => ({
  rating: puzzleRating(),
  history: [
    { at: '2026-12-01T10:00:00Z', rating: 1480 },
    { at: '2026-12-02T10:00:00Z', rating: 1490 },
    { at: '2026-12-03T10:00:00Z', rating: 1500 },
  ],
  themes: [{ theme: 'fork', attempts: 4, solved: 3 }],
  rushBests: [],
  ...over,
})

export const attemptResult = (solved: boolean, before: number, after: number, over: Partial<PuzzleAttemptResult> = {}): PuzzleAttemptResult => ({
  rated: true,
  solved,
  before,
  after,
  rating: puzzleRating({ rating: after }),
  ...over,
})

export const daily = (over: Partial<DailyPuzzle> = {}): DailyPuzzle => ({
  date: '2026-12-04',
  puzzle: { ...MATE_IN_2, id: 'd1' },
  solvedBy: [],
  mine: null,
  rated: true,
  ...over,
})

export const rushRun = (over: Partial<RushRun> = {}): RushRun => ({
  id: 7,
  mode: 'THREE_MINUTES',
  seconds: 180,
  lives: 3,
  puzzles: ['r1', 'r2', 'r3', 'r4', 'r5'].map((id) => ({ ...MATE_IN_2, id })),
  startedAt: '2026-12-04T12:00:00Z',
  ...over,
})
