// DTOs mirroring the Spring Boot API (see docs/API.md).

export type Role = 'USER' | 'ADMIN'
export type GameResult = 'WHITE_WIN' | 'BLACK_WIN' | 'DRAW'
export type GameStatus = 'PENDING' | 'CONFIRMED' | 'DISPUTED' | 'VOIDED'
/** Over the board (logged afterwards) or online (played on the site). Each has its own rating. */
export type GameMode = 'OTB' | 'ONLINE'
export type TournamentFormat = 'ROUND_ROBIN' | 'SINGLE_ELIMINATION' | 'SWISS'
export type TournamentStatus = 'REGISTRATION' | 'IN_PROGRESS' | 'COMPLETED' | 'CANCELLED'
/** Over the board (results logged and confirmed) or online (games started and refereed by the server). */
export type PlayMode = 'OTB' | 'ONLINE'
/** Who lost a pairing without playing it (no first move in time, or withdrew); BOTH: neither showed up. */
export type Forfeit = 'WHITE' | 'BLACK' | 'BOTH'
export type MatchStatus = 'WAITING' | 'READY' | 'COMPLETED' | 'BYE'

export interface PlayerRef {
  id: number
  username: string
  realName: string
  rating: number
  rd: number
  provisional: boolean
}

export interface Me extends PlayerRef {
  role: Role
  ratedGames: number
}

export interface Profile extends PlayerRef {
  role: Role
  rank: number | null
  memberSince: string
  ratedGames: number
  peakRating: number
  /** The separate online rating. */
  online: OnlineRating
}

export interface OnlineRating {
  rating: number
  rd: number
  provisional: boolean
  /** Rated online games played. */
  games: number
  peak: number
  rank: number | null
}

export interface RatingDelta {
  before: number
  after: number
}

export interface Game {
  id: number
  white: PlayerRef
  black: PlayerRef
  result: GameResult
  status: GameStatus
  playedAt: string
  createdAt: string
  reportedBy: PlayerRef
  confirmedBy: PlayerRef | null
  confirmedAt: string | null
  autoConfirmAt: string | null
  opening: string | null
  eco: string | null
  notes: string | null
  moves: string | null
  disputeReason: string | null
  tournament: { id: number; name: string; matchId: number; round: number } | null
  ratingChange: { white: RatingDelta; black: RatingDelta } | null
  canConfirm: boolean
  canDispute: boolean
  canWithdraw: boolean
  canEditMoves: boolean
  commentCount: number
  kudosCount: number
  kudosGivenByMe: boolean
  canGiveKudos: boolean
  mode: GameMode
  /** Online games: "10+5" or "3d". */
  timeControl: string | null
}

export interface GameComment {
  id: number
  /** The thread's first comment, for replies. */
  parentId: number | null
  /** Null for a deleted comment kept because it has replies. */
  author: PlayerRef | null
  replyTo: PlayerRef | null
  body: string
  createdAt: string
  editedAt: string | null
  deleted: boolean
  likeCount: number
  likedByMe: boolean
  likedBy: PlayerRef[]
  canEdit: boolean
  canDelete: boolean
  canLike: boolean
  replies: GameComment[]
}

export interface CommentLikes {
  likeCount: number
  likedByMe: boolean
  likedBy: PlayerRef[]
}

export interface GameContext {
  expected: { white: number; black: number }
  upset: boolean
  meeting: number | null
  headToHead: { games: number; whiteWins: number; draws: number; blackWins: number; firstPlayedAt: string | null }
  recent: { id: number; playedAt: string; whiteId: number; result: GameResult }[]
}

export interface Kudos {
  count: number
  givenByMe: boolean
  givers: PlayerRef[]
}

export interface Page<T> {
  content: T[]
  page: number
  size: number
  totalElements: number
  totalPages: number
}

export interface YearGameRef {
  id: number
  white: PlayerRef
  black: PlayerRef
  result: GameResult
  playedAt: string
}

/** A win against the odds; `expected` is the winner's expected score (0–1) before the game. */
export interface YearUpset {
  gameId: number
  playedAt: string
  winner: PlayerRef
  loser: PlayerRef
  expected: number
  winnerRating: number
  loserRating: number
  winnerWhite: boolean
  /** The final position when the moves were recorded (and play out), and the move that led to it ("h5f7"). */
  fen: string | null
  lastMove: string | null
}

/** Puzzles tried in the year: `rating` after the last rated one, `rushBest` the year's best Puzzle Rush run. */
export interface YearPuzzles {
  attempted: number
  solved: number
  rating: number | null
  rushBest: { mode: RushMode; score: number } | null
}

export interface YearStreak {
  player: PlayerRef
  length: number
  from: string
  to: string
}

export interface YearBuzz {
  game: YearGameRef
  kudos: number
  comments: number
}

/** "Årets sjakk" for one player. With `games: 0` everything else is empty. */
export interface PlayerYear {
  year: number
  /** The year is over. */
  complete: boolean
  player: PlayerRef
  games: number
  wins: number
  draws: number
  losses: number
  points: number
  ratingStart: number | null
  ratingEnd: number | null
  ratingPeak: number | null
  ratingByMonth: { month: string; rating: number }[]
  bestMonth: { month: string; games: number; wins: number; draws: number; losses: number; overExpected: number; ratingChange: number } | null
  biggestUpset: YearUpset | null
  rival: { opponent: PlayerRef; games: number; wins: number; draws: number; losses: number } | null
  longestWinStreak: YearStreak | null
  favoriteOpening: { name: string; games: number; scorePct: number } | null
  /** 1 = Monday … 7 = Sunday */
  busiestWeekday: { day: number; games: number } | null
  monthsActive: number
  mostKudos: YearBuzz | null
  gamesWithMoves: number
  rankByGames: number | null
  players: number
  awards: { month: string; kind: AwardKind }[]
  onlineGames: number
  /** Wins with an expected score of 45 % or less. */
  underdogWins: number
  /** Wins in 25 moves or fewer (games with the moves recorded). */
  quickWins: number
  /** Losses followed straight away by a win. */
  bounceBacks: number
  /** Own moves in the games with moves recorded. */
  movesPlayed: number
  /** Moves per game, over the games with moves recorded. */
  averageGameLength: number | null
  /** From the saved engine analyses. `score` is the player's (1, 0.5, 0). */
  accuracy: {
    games: number
    average: number
    best: { gameId: number; playedAt: string; opponent: PlayerRef; accuracy: number; score: number } | null
  } | null
  /** Can be there even with no games. */
  puzzles: YearPuzzles | null
}

export interface GroupYear {
  year: number
  complete: boolean
  games: number
  players: number
  whiteWins: number
  draws: number
  blackWins: number
  gamesWithMoves: number
  kudos: number
  comments: number
  busiestMonth: { month: string; games: number } | null
  busiestWeekday: { day: number; games: number } | null
  gameOfTheYear: YearBuzz | null
  giantKiller: YearUpset | null
  awardLeaders: { player: PlayerRef; playerOfMonth: number; mostActive: number }[]
  mostGames: { player: PlayerRef; games: number }[]
  climbers: { player: PlayerRef; change: number; start: number; end: number }[]
  longestWinStreak: YearStreak | null
  /** `a` has at least as many wins as `b`. */
  topRivalry: { a: PlayerRef; b: PlayerRef; games: number; aWins: number; draws: number; bWins: number } | null
  onlineGames: number
  /** Half-moves recorded in the year's games. */
  plies: number
  /** `scorePct` is white's score with it. */
  topOpening: { name: string; games: number; scorePct: number } | null
  bestAccuracy: { gameId: number; playedAt: string; player: PlayerRef; opponent: PlayerRef; accuracy: number } | null
  puzzlesSolved: number
  topSolver: { player: PlayerRef; games: number } | null
}

export type AwardKind = 'PLAYER_OF_MONTH' | 'MOST_ACTIVE' | 'MOST_ACCURATE'

/** A decided monthly award. `overExpected` = points − expected (from Glicko-2 before each game). */
export interface Award {
  /** "2026-10" */
  month: string
  kind: AwardKind
  player: PlayerRef
  games: number
  points: number
  expected: number
  overExpected: number
  ratingChange: number
  /** MOST_ACCURATE only: average accuracy over the month's analysed games (`games` counts those). */
  accuracy: number | null
  decidedAt: string
}

export interface AwardStanding {
  player: PlayerRef
  games: number
  wins: number
  draws: number
  losses: number
  points: number
  expected: number
  overExpected: number
  ratingChange: number
  /** Played at least `minGames`. */
  qualified: boolean
}

export interface AwardCategory {
  /** Set once the month is decided and someone qualified. */
  winner: Award | null
  standings: AwardStanding[]
}

export interface AwardRace {
  month: string
  status: 'LIVE' | 'DECIDING' | 'DECIDED'
  endsAt: string
  decidesAt: string
  minGames: number
  playerOfMonth: AwardCategory
  mostActive: AwardCategory
  mostAccurate: AccuracyCategory
}

export interface AccuracyStanding {
  player: PlayerRef
  /** Analysed games with at least 10 of their own moves. */
  games: number
  accuracy: number
  qualified: boolean
}

export interface AccuracyCategory {
  winner: Award | null
  standings: AccuracyStanding[]
}

/** One position as the engine saw it; the same shape as the website's PositionEval. */
export interface SavedEval {
  score: { cp: number } | { mate: number; by: 'w' | 'b' }
  best: string | null
  /** The second-best move's score; absent in analyses saved before it was asked for, and with one legal move. */
  second?: { cp: number } | { mate: number; by: 'w' | 'b' } | null
}

/** A game's engine analysis, saved by the first browser that reviewed it. Accuracy computed by the server. */
export interface SavedAnalysis {
  gameId: number
  depth: number
  /** One per position; null for a position the engine is off for now (fair play: an online game is in it). */
  evals: (SavedEval | null)[]
  white: { moves: number; accuracy: number }
  black: { moves: number; accuracy: number }
  analysedAt: string
}

export interface GameAccuracy {
  gameId: number
  accuracy: number
  colour: 'WHITE' | 'BLACK'
  result: GameResult
  opponent: PlayerRef
  playedAt: string
}

/** A player's accuracy over their analysed, confirmed games. `recent` is oldest first. */
export interface PlayerAccuracy {
  games: number
  average: number | null
  best: GameAccuracy | null
  recent: GameAccuracy[]
}

/**
 * "Played like" fitted to the group's ratings: rating ≈ intercept + slope × accuracy, kept between `low` and
 * `high` (the lowest and highest rating in the fit). All null until enough games.
 */
export interface Calibration {
  samples: number
  minSamples: number
  intercept: number | null
  slope: number | null
  low: number | null
  high: number | null
}

export interface RatingPoint {
  date: string
  rating: number
  rd: number
  gameId: number | null
  opponent: string | null
  result: 'W' | 'D' | 'L' | null
}

export interface LeaderboardRow {
  rank: number | null
  player: PlayerRef
  games: number
  wins: number
  draws: number
  losses: number
  lastPlayedAt: string | null
  trend: number
}

export interface Tally {
  games: number
  wins: number
  draws: number
  losses: number
  scorePct: number
}

export interface Stats {
  player: Profile
  totals: Tally & { winRate: number }
  white: Tally
  black: Tally
  favoriteColor: 'WHITE' | 'BLACK' | null
  streaks: {
    longestWin: number
    longestLoss: number
    longestUnbeaten: number
    current: { type: 'WIN' | 'DRAW' | 'LOSS' | null; length: number }
  }
  ratingHistory: RatingPoint[]
  /** The online rating's own line. */
  onlineRatingHistory: RatingPoint[]
  /** Where the online line starts (the over-the-board rating it began from), or null. */
  onlineStartRating: number | null
  peakRating: number
  lowestRating: number
  headToHead: (Tally & { opponent: PlayerRef; lastPlayedAt: string })[]
  nemesis: { opponent: PlayerRef; losses: number } | null
  favoriteVictim: { opponent: PlayerRef; wins: number } | null
  bestWin: { gameId: number; opponent: PlayerRef; opponentRating: number; playedAt: string } | null
  favoriteOpening: { name: string; games: number; scorePct: number } | null
  recentForm: ('W' | 'D' | 'L')[]
  activity: { month: string; games: number }[]
  tournamentWins: number
}

export interface TournamentSummary {
  id: number
  name: string
  format: TournamentFormat
  status: TournamentStatus
  doubleRoundRobin: boolean
  /** Swiss: the planned number of rounds (requested at creation, settled when it starts). */
  swissRounds: number | null
  participantCount: number
  createdBy: PlayerRef
  winner: PlayerRef | null
  createdAt: string
  startedAt: string | null
  completedAt: string | null
  mode: PlayMode
  /** Online: the clock of every game; null over the board. */
  timeControl: TimeControl | null
  /** Online: whether the games count for the online rating. */
  rated: boolean
  /** Online: the next round starts by itself when the last game of a round ends. */
  autoAdvance: boolean
  /** Online clock tournaments: the agreed start time, if any. */
  startsAt: string | null
  /** Starts by itself at {@code startsAt} (if enough have joined). */
  autoStart: boolean
  /** Online: the round being played (null before the start). */
  onlineRound: number | null
}

/** A pairing's latest online game, as the live cards show it. */
export interface MatchOnline {
  id: number
  status: OnlineStatus
  result: GameResult | null
  endReason: EndReason | null
  white: PlayerRef
  black: PlayerRef
  fen: string
  lastMove: string | null
  turn: Colour
  plies: number
  clock: OnlineClock
  /** 1 for the first game; knockout replays count up. */
  number: number
  /** Knockout, from the third game: a draw sends Black through. */
  armageddon: boolean
  startedAt: string
  endedAt: string | null
}

export interface MatchGame {
  id: number
  whiteId: number
  blackId: number
  result: GameResult
  status: GameStatus
  playedAt: string
}

export interface Match {
  id: number
  round: number
  board: number
  white: PlayerRef | null
  black: PlayerRef | null
  status: MatchStatus
  result: GameResult | null
  winner: PlayerRef | null
  games: MatchGame[]
  openGameId: number | null
  needsReplay: boolean
  forfeit: Forfeit | null
  /** Online: the pairing's latest game (null before its round has started). */
  onlineGameId: number | null
  online: MatchOnline | null
}

export interface Standing {
  rank: number
  player: PlayerRef
  played: number
  wins: number
  draws: number
  losses: number
  points: number
  sonnebornBerger: number
  /** Swiss: rounds sat out (each worth a point) and the Buchholz tie-break; 0 and null otherwise. */
  byes: number
  buchholz: number | null
  /** Left an online tournament while it was running. */
  withdrawn: boolean
}

export interface TournamentDetail {
  summary: TournamentSummary
  participants: { player: PlayerRef; seed: number | null; withdrawn: boolean }[]
  rounds: { number: number; name: string; matches: Match[] }[]
  standings: Standing[] | null
  currentRound: number | null
  totalRounds: number
  completedMatches: number
  totalMatches: number
  canManage: boolean
  canJoin: boolean
  joined: boolean
  /** Online, rounds started by hand: the organiser can start {@code nextRound} now. */
  canStartNextRound: boolean
  nextRound: number | null
  /** Online: the caller can leave the running tournament (the rest is lost by forfeit). */
  canWithdraw: boolean
}

/** The new-tournament form. The online fields are for `mode: 'ONLINE'`. */
export interface CreateTournament {
  name: string
  format: TournamentFormat
  doubleRoundRobin: boolean
  participantIds: number[]
  rounds?: number
  mode?: PlayMode
  kind?: ClockKind
  initialSeconds?: number
  incrementSeconds?: number
  daysPerMove?: number
  rated?: boolean
  autoAdvance?: boolean
  startsAt?: string | null
  autoStart?: boolean
}

export interface MyMatch {
  matchId: number
  tournamentId: number
  tournamentName: string
  format: TournamentFormat
  round: number
  totalRounds: number
  /** English name from the server; the UI computes a localised one with `roundName()` */
  roundName: string
  white: PlayerRef
  black: PlayerRef
  needsReplay: boolean
}

export interface Invite {
  id: number
  createdBy: PlayerRef | null
  createdAt: string
  expiresAt: string
  maxUses: number
  useCount: number
  uses: { player: PlayerRef; usedAt: string }[]
  status: 'ACTIVE' | 'USED' | 'EXPIRED' | 'REVOKED'
}

export interface CreatedInvite {
  id: number
  code: string
  expiresAt: string
  maxUses: number
}

export interface AdminUser {
  id: number
  username: string
  realName: string
  role: Role
  enabled: boolean
  createdAt: string
  ratedGames: number
  rating: number
  /** The person deleted their account; it can't be switched back on. */
  deleted: boolean
}

export type LiveStatus = 'LIVE' | 'FINISHED' | 'ABANDONED'

/** A game being played right now. `version` counts saves; `canRecord`: you're a player (or an admin). */
export interface LiveGame {
  id: number
  white: PlayerRef
  black: PlayerRef
  status: LiveStatus
  moves: string | null
  version: number
  startedAt: string
  updatedAt: string
  gameId: number | null
  canRecord: boolean
}

export interface RivalryRecord {
  games: number
  aWins: number
  draws: number
  bWins: number
  aPoints: number
}

/** Two players against each other, from A's side. Confirmed games only; `games` newest first. */
export interface Rivalry {
  a: PlayerRef
  b: PlayerRef
  overall: RivalryRecord
  aAsWhite: RivalryRecord
  aAsBlack: RivalryRecord
  currentStreak: { side: 'A' | 'B' | null; length: number }
  longestStreak: { side: 'A' | 'B' | null; length: number }
  /** The biggest win against a higher-rated opponent (rating gap before the game). */
  biggestUpset: { gameId: number; winner: 'A' | 'B'; gap: number; playedAt: string } | null
  /** Their best-played analysed games against each other. */
  bestGames: { gameId: number; playedAt: string; aAccuracy: number; bAccuracy: number; average: number }[]
  games: Game[]
}

// ---- online play ------------------------------------------------------------------------------------

export type Colour = 'WHITE' | 'BLACK'
export type ChallengeColour = Colour | 'RANDOM'
export type ClockKind = 'LIVE' | 'DAILY'
export type OnlineStatus = 'ACTIVE' | 'FINISHED' | 'ABORTED'
export type EndReason =
  | 'CHECKMATE'
  | 'STALEMATE'
  | 'REPETITION'
  | 'FIFTY_MOVES'
  | 'INSUFFICIENT_MATERIAL'
  | 'RESIGNATION'
  | 'AGREEMENT'
  | 'TIMEOUT'
  | 'TIMEOUT_VS_INSUFFICIENT'
  /** Tournament games: no first move in time, or withdrew (on an aborted game: neither showed up). */
  | 'FORFEIT'
  /** Tournament games: a player withdrew from the tournament during the game. */
  | 'WITHDREW'

/** The tournament an online game was started for. {@code game}: which game of a knockout pairing (replays). */
export interface TournamentGameRef {
  id: number
  name: string
  format: TournamentFormat
  matchId: number
  round: number
  totalRounds: number
  game: number
  armageddon: boolean
}

export interface TimeControl {
  kind: ClockKind
  initialSeconds: number
  incrementSeconds: number
  daysPerMove: number
  /** "10+5" or "3d" */
  label: string
}

/** Players carry their online rating. {@code opponent} null: open to anyone. */
export interface Challenge {
  id: number
  createdBy: PlayerRef
  opponent: PlayerRef | null
  /** The colour the creator plays. */
  colour: ChallengeColour
  rated: boolean
  timeControl: TimeControl
  createdAt: string
  expiresAt: string
}

export interface ChallengeRequest {
  opponentId: number | null
  colour: ChallengeColour
  rated: boolean
  kind: ClockKind
  initialSeconds?: number
  incrementSeconds?: number
  daysPerMove?: number
}

/** As of {@code serverTime}; the page counts down from there. */
export interface OnlineClock {
  whiteMs: number
  blackMs: number
  running: boolean
  toMove: Colour
  serverTime: string
  /** Before both first moves: when the next one has to come, or the game is cancelled. */
  firstMoveBy: string | null
  /** Daily games: when the side to move has to have moved. */
  deadline: string | null
}

export interface OnlineGame {
  id: number
  white: PlayerRef
  black: PlayerRef
  rated: boolean
  timeControl: TimeControl
  status: OnlineStatus
  result: GameResult | null
  endReason: EndReason | null
  moves: string | null
  plies: number
  /** "e2e4" */
  lastMove: string | null
  fen: string
  turn: Colour
  clock: OnlineClock
  drawOfferBy: number | null
  /** Null for a spectator. */
  myColour: Colour | null
  canAbort: boolean
  /** The confirmed game it became (rated games with a result). */
  gameId: number | null
  ratingChange: { white: RatingDelta; black: RatingDelta } | null
  /** For the players of a rated game being played: how their online rating would move with each result. */
  stakes: { win: number; draw: number; loss: number } | null
  /** The players' conversation, oldest first (empty for anyone else, and in lists). */
  chat: ChatMessage[]
  startedAt: string
  endedAt: string | null
  /** Changes whenever anything does, chat included. */
  version: number
  /** The tournament it was started for, or null. */
  tournament: TournamentGameRef | null
}

export interface ChatMessage {
  id: number
  authorId: number
  text: string
  sentAt: string
}

/**
 * A game being played, as the Watch page shows it: the position and the clock, nothing more (no moves, no
 * chat). {@code myColour}: yours, or null. {@code lastMoveAt}: null before the first move.
 */
export interface WatchGame {
  id: number
  white: PlayerRef
  black: PlayerRef
  rated: boolean
  timeControl: TimeControl
  plies: number
  lastMove: string | null
  fen: string
  turn: Colour
  clock: OnlineClock
  myColour: Colour | null
  startedAt: string
  lastMoveAt: string | null
  tournament: TournamentGameRef | null
}

/** Fair play: the positions the engine is off for, as keys (see chess/fairPlay.ts); `version` changes with them. */
export interface LockedPositions {
  version: string
  keys: string[]
}

/** {@code live}: clock games, strongest pair first. {@code daily}: latest move first. */
export interface Watch {
  version: string
  live: WatchGame[]
  daily: WatchGame[]
}

export interface Lobby {
  challengesToMe: Challenge[]
  myChallenges: Challenge[]
  openChallenges: Challenge[]
  myGames: OnlineGame[]
  /** My games where it's my move, clock games first. */
  myTurn: OnlineGame[]
  /** Every game being played. */
  playing: OnlineGame[]
  recent: OnlineGame[]
}

// ---- Puzzles ---------------------------------------------------------------------------------------------
// Puzzles come from the Lichess puzzle database (CC0). Lichess format: `fen` is the position before the
// opponent's move; `moves` (UCI) starts with that move, then yours, their reply, yours... (see chess/puzzle.ts).

export interface Puzzle {
  id: string
  fen: string
  moves: string[]
  /** Lichess's rating of the puzzle (fixed). */
  rating: number
  themes: string[]
  /** The Lichess game it comes from. */
  gameUrl: string | null
  openingTags: string[]
}

/** Your puzzle rating (Glicko-2, starts at 1500; provisional while uncertain). */
export interface PuzzleRating {
  rating: number
  rd: number
  provisional: boolean
  /** Rated attempts, and how many of them were solved. */
  attempts: number
  solved: number
  /** Rated puzzles solved in a row now, and the most ever. */
  streak: number
  bestStreak: number
}

export interface PuzzleAttemptResult {
  /** Only the first try at a puzzle counts for the rating. */
  rated: boolean
  solved: boolean
  /** Your rating before and after (equal when not rated). */
  before: number
  after: number
  rating: PuzzleRating
}

export type RushMode = 'THREE_MINUTES' | 'FIVE_MINUTES' | 'SURVIVAL'

export interface RushRun {
  id: number
  mode: RushMode
  /** The time limit; null for survival (no clock, just three lives). */
  seconds: number | null
  lives: number
  /** Easy to hard; more than anyone gets through. */
  puzzles: Puzzle[]
  startedAt: string
}

/** One puzzle of a run: played in the order the run served them. */
export interface RushAnswer {
  id: string
  solved: boolean
}

export interface RushResult {
  score: number
  /** Your best in this mode, this run included, and whether this run set it. */
  best: number
  newBest: boolean
  /** Your place among the group's bests in this mode (1 = top). */
  rank: number
}

export interface PuzzleStats {
  rating: PuzzleRating
  /** Your rating after each of your last rated attempts, oldest first. */
  history: { at: string; rating: number }[]
  /** How you do per theme (rated attempts), most attempted first. */
  themes: { theme: string; attempts: number; solved: number }[]
  /** Your best Puzzle Rush score per mode (modes never played are missing). */
  rushBests: { mode: RushMode; score: number; at: string }[]
}

export interface PuzzleTheme {
  theme: string
  /** Puzzles with this theme. */
  count: number
}

/** The same puzzle for everyone, one per day (Europe/Oslo). */
export interface DailyPuzzle {
  date: string
  puzzle: Puzzle
  /** Who has solved it today on their first try at it ever, first first. */
  solvedBy: { player: PlayerRef; seconds: number }[]
  /** Your own try today, if any. */
  mine: { solved: boolean; seconds: number } | null
  /** Whether your next try counts for your rating (only a first try at a puzzle ever does). */
  rated: boolean
}

export interface PuzzleLeaderboard {
  ratings: { player: PlayerRef; rating: number; rd: number; provisional: boolean; attempts: number; solved: number }[]
  rush: { mode: RushMode; entries: { player: PlayerRef; score: number; at: string }[] }[]
}

// ---- Improve your game: your own mistakes as exercises ----------------------------------------------------

export interface Mistake {
  gameId: number
  /** The move that went wrong: 1 = White's first move. */
  ply: number
  /** The position before it, you to move. */
  fen: string
  /** The opponent's move just before (to highlight), UCI; null at the start. */
  lastMove: string | null
  colour: Colour
  judgement: 'MISTAKE' | 'BLUNDER'
  played: { uci: string; san: string }
  /** The engine's move. */
  best: { uci: string; san: string }
  /** Your chance of winning (0–100) with the engine's move, and after the move you played. */
  winBefore: number
  winAfter: number
  opponent: PlayerRef
  playedAt: string
  attempts: number
  /** Found the right move at least once. */
  solved: boolean
}

export interface ImproveOverview {
  /** Unsolved first, then by how recent the game is. */
  mistakes: Mistake[]
  /** Your confirmed games with an engine analysis, and without one (most recent first, at most 20). */
  analysedGames: number
  unanalysed: { gameId: number; playedAt: string; opponent: PlayerRef; colour: Colour }[]
}
