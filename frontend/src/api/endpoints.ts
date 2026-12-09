import type { ExplorerGame } from '../chess/explorer'
import { api, ApiError, json } from './client'
import type {
  AdminUser,
  Award,
  AwardRace,
  Calibration,
  Challenge,
  ChallengeRequest,
  CommentLikes,
  CreatedInvite,
  DailyPuzzle,
  Game,
  GameComment,
  GameContext,
  GameMode,
  GameResult,
  GameStatus,
  GroupYear,
  ImproveOverview,
  Invite,
  Kudos,
  LeaderboardRow,
  LiveGame,
  Lobby,
  LockedPositions,
  Me,
  Mistake,
  MyMatch,
  OnlineGame,
  Page,
  PlayerAccuracy,
  PlayerRef,
  PlayerYear,
  Profile,
  Puzzle,
  PuzzleAttemptResult,
  PuzzleLeaderboard,
  PuzzleStats,
  PuzzleTheme,
  Rivalry,
  Role,
  RushAnswer,
  RushMode,
  RushResult,
  RushRun,
  SavedAnalysis,
  SavedEval,
  Stats,
  TournamentDetail,
  TournamentFormat,
  TournamentSummary,
  Watch,
} from './types'

export const authApi = {
  csrf: () => api<void>('/api/auth/csrf'),
  me: () => api<Me>('/api/auth/me'),
  login: (username: string, password: string) =>
    api<Me>('/api/auth/login', { method: 'POST', body: json({ username, password }) }),
  register: (body: { username: string; realName: string; password: string; inviteCode: string }) =>
    api<Me>('/api/auth/register', { method: 'POST', body: json(body) }),
  logout: () => api<void>('/api/auth/logout', { method: 'POST' }),
  checkReset: (token: string) =>
    api<{ username: string; realName: string; expiresAt: string }>('/api/auth/password-reset/check', {
      method: 'POST',
      body: json({ token }),
    }),
  resetPassword: (token: string, newPassword: string) =>
    api<Me>('/api/auth/password-reset', { method: 'POST', body: json({ token, newPassword }) }),
}

export const usersApi = {
  list: () => api<PlayerRef[]>('/api/users'),
  profile: (username: string) => api<Profile>(`/api/users/${encodeURIComponent(username)}`),
  stats: (username: string) => api<Stats>(`/api/users/${encodeURIComponent(username)}/stats`),
  updateMe: (realName: string) => api<Me>('/api/users/me', { method: 'PATCH', body: json({ realName }) }),
  changePassword: (currentPassword: string, newPassword: string) =>
    api<void>('/api/users/me/password', { method: 'POST', body: json({ currentPassword, newPassword }) }),
  /** Everything stored about you. */
  exportData: () => api<Record<string, unknown>>('/api/users/me/export'),
  deleteAccount: (password: string) => api<void>('/api/users/me/delete', { method: 'POST', body: json({ password }) }),
}

export interface NewGame {
  whiteId: number
  blackId: number
  result: GameResult
  playedAt: string
  opening?: string
  eco?: string
  notes?: string
  moves?: string
  matchId?: number
}

export const gamesApi = {
  list: (params: { player?: string; status?: GameStatus; page?: number; size?: number }) => {
    const q = new URLSearchParams()
    if (params.player) q.set('player', params.player)
    if (params.status) q.set('status', params.status)
    q.set('page', String(params.page ?? 0))
    q.set('size', String(params.size ?? 20))
    return api<Page<Game>>(`/api/games?${q}`)
  },
  pending: () => api<Game[]>('/api/games/pending'),
  get: (id: number) => api<Game>(`/api/games/${id}`),
  create: (body: NewGame) => api<Game>('/api/games', { method: 'POST', body: json(body) }),
  confirm: (id: number) => api<Game>(`/api/games/${id}/confirm`, { method: 'POST' }),
  dispute: (id: number, reason: string) =>
    api<Game>(`/api/games/${id}/dispute`, { method: 'POST', body: json({ reason }) }),
  withdraw: (id: number) => api<Game>(`/api/games/${id}/withdraw`, { method: 'POST' }),
  context: (id: number) => api<GameContext>(`/api/games/${id}/context`),
  updateMoves: (id: number, moves: string | null) =>
    api<Game>(`/api/games/${id}/moves`, { method: 'PATCH', body: json({ moves }) }),
}

export const analysisApi = {
  /** Null when nobody has analysed the game yet. */
  get: (gameId: number) =>
    api<SavedAnalysis>(`/api/games/${gameId}/analysis`).catch((e: unknown) => {
      if (e instanceof ApiError && e.status === 404 && e.code === 'analysis.not_found') return null
      throw e
    }),
  /** Saves it unless someone was first; returns the one that's kept. */
  save: (gameId: number, depth: number, evals: SavedEval[]) =>
    api<SavedAnalysis>(`/api/games/${gameId}/analysis`, { method: 'POST', body: json({ depth, evals }) }),
  forget: (gameId: number) => api<void>(`/api/admin/games/${gameId}/analysis`, { method: 'DELETE' }),
  player: (username: string) => api<PlayerAccuracy>(`/api/users/${encodeURIComponent(username)}/accuracy`),
  calibration: () => api<Calibration>('/api/analysis/calibration'),
}

export const pushApi = {
  /** Null when push notifications are off on the server. */
  key: () => api<{ publicKey: string | null }>('/api/push/key'),
  status: (endpoint: string) => api<{ subscribed: boolean }>('/api/push/status', { method: 'POST', body: json({ endpoint }) }),
  subscribe: (sub: { endpoint: string; keys: { p256dh: string; auth: string } }) =>
    api<void>('/api/push/subscriptions', { method: 'POST', body: json(sub) }),
  unsubscribe: (endpoint: string) => api<void>('/api/push/subscriptions/remove', { method: 'POST', body: json({ endpoint }) }),
  test: () => api<{ sent: number }>('/api/push/test', { method: 'POST' }),
}

export const openingsApi = {
  /** Confirmed games with their first moves (at most 30 half-moves) or a typed opening name. */
  games: (player?: string) => api<ExplorerGame[]>(`/api/openings/games${player ? `?player=${encodeURIComponent(player)}` : ''}`),
}

export const rivalryApi = {
  get: (a: string, b: string) => api<Rivalry>(`/api/rivalry/${encodeURIComponent(a)}/${encodeURIComponent(b)}`),
}

export const socialApi = {
  comments: (gameId: number) => api<GameComment[]>(`/api/games/${gameId}/comments`),
  addComment: (gameId: number, body: string, parentId?: number) =>
    api<GameComment>(`/api/games/${gameId}/comments`, { method: 'POST', body: json({ body, parentId }) }),
  likeComment: (gameId: number, id: number) =>
    api<CommentLikes>(`/api/games/${gameId}/comments/${id}/like`, { method: 'PUT' }),
  unlikeComment: (gameId: number, id: number) =>
    api<CommentLikes>(`/api/games/${gameId}/comments/${id}/like`, { method: 'DELETE' }),
  editComment: (gameId: number, id: number, body: string) =>
    api<GameComment>(`/api/games/${gameId}/comments/${id}`, { method: 'PATCH', body: json({ body }) }),
  deleteComment: (gameId: number, id: number) =>
    api<void>(`/api/games/${gameId}/comments/${id}`, { method: 'DELETE' }),
  kudos: (gameId: number) => api<Kudos>(`/api/games/${gameId}/kudos`),
  giveKudos: (gameId: number) => api<Kudos>(`/api/games/${gameId}/kudos`, { method: 'PUT' }),
  takeKudos: (gameId: number) => api<Kudos>(`/api/games/${gameId}/kudos`, { method: 'DELETE' }),
}

export const leaderboardApi = {
  get: (pool: GameMode = 'OTB') => api<LeaderboardRow[]>(pool === 'OTB' ? '/api/leaderboard' : `/api/leaderboard?pool=${pool}`),
}

export const awardsApi = {
  /** Standings for a month ("2026-10"); this month when left out. */
  race: (month?: string) => api<AwardRace>(`/api/awards/race${month ? `?month=${encodeURIComponent(month)}` : ''}`),
  /** Awards that were won, newest first; one person's with `player`. */
  list: (player?: string) => api<Award[]>(`/api/awards${player ? `?player=${encodeURIComponent(player)}` : ''}`),
}

export const yearApi = {
  group: (year: number) => api<GroupYear>(`/api/year/${year}`),
  player: (year: number, username: string) => api<PlayerYear>(`/api/year/${year}/players/${encodeURIComponent(username)}`),
}

export const tournamentsApi = {
  list: () => api<TournamentSummary[]>('/api/tournaments'),
  get: (id: number) => api<TournamentDetail>(`/api/tournaments/${id}`),
  create: (body: { name: string; format: TournamentFormat; doubleRoundRobin: boolean; participantIds: number[]; rounds?: number }) =>
    api<TournamentDetail>('/api/tournaments', { method: 'POST', body: json(body) }),
  setParticipants: (id: number, participantIds: number[]) =>
    api<TournamentDetail>(`/api/tournaments/${id}/participants`, { method: 'PUT', body: json({ participantIds }) }),
  action: (id: number, action: 'join' | 'leave' | 'start' | 'cancel') =>
    api<TournamentDetail>(`/api/tournaments/${id}/${action}`, { method: 'POST' }),
  myMatches: () => api<MyMatch[]>('/api/tournaments/matches/mine'),
}

export const invitesApi = {
  list: () => api<Invite[]>('/api/invites'),
  /** Both optional. Several people (maxUses > 1) is admin-only. */
  create: (opts: { maxUses?: number; validHours?: number } = {}) =>
    api<CreatedInvite>('/api/invites', { method: 'POST', body: json(opts) }),
  revoke: (id: number) => api<void>(`/api/invites/${id}`, { method: 'DELETE' }),
}

export const adminApi = {
  disputed: () => api<Game[]>('/api/admin/games/disputed'),
  /** Pending results that won't confirm themselves: a player's account is disabled or deleted. */
  held: () => api<Game[]>('/api/admin/games/held'),
  resolve: (id: number, action: 'CONFIRM' | 'VOID', result?: GameResult) =>
    api<Game>(`/api/admin/games/${id}/resolve`, { method: 'POST', body: json({ action, result }) }),
  users: () => api<AdminUser[]>('/api/admin/users'),
  updateUser: (id: number, body: { role?: Role; enabled?: boolean }) =>
    api<AdminUser>(`/api/admin/users/${id}`, { method: 'PATCH', body: json(body) }),
  passwordReset: (userId: number) =>
    api<{ token: string; expiresAt: string }>(`/api/admin/users/${userId}/password-reset`, { method: 'POST' }),
  recompute: () =>
    api<{ games: number; players: number; millis: number }>('/api/admin/ratings/recompute', { method: 'POST' }),
  chat: () => api<{ configured: boolean }>('/api/admin/chat'),
  chatTest: () => api<void>('/api/admin/chat/test', { method: 'POST' }),
}

export const liveApi = {
  running: () => api<LiveGame[]>('/api/live'),
  get: (id: number) => api<LiveGame>(`/api/live/${id}`),
  start: (whiteId: number, blackId: number) => api<LiveGame>('/api/live', { method: 'POST', body: json({ whiteId, blackId }) }),
  /** Refused with `live.out_of_date` if someone saved since `version`. */
  saveMoves: (id: number, moves: string | null, version: number) =>
    api<LiveGame>(`/api/live/${id}/moves`, { method: 'PUT', body: json({ moves, version }) }),
  /** Logs the result as an ordinary game for the opponent to confirm. */
  finish: (id: number, result: GameResult) => api<Game>(`/api/live/${id}/finish`, { method: 'POST', body: json({ result }) }),
  abandon: (id: number) => api<void>(`/api/live/${id}/abandon`, { method: 'POST' }),
}

export const onlineApi = {
  lobby: () => api<Lobby>('/api/online'),
  /** The games being played. With {@code since} (the version the page has): undefined if nothing has changed. */
  watch: (since?: string) =>
    api<Watch | undefined>(since === undefined ? '/api/online/watch' : `/api/online/watch?since=${encodeURIComponent(since)}`),
  /** The positions the engine is off for (fair play), as keys; see chess/fairPlay.ts. */
  lockedPositions: () => api<LockedPositions>('/api/online/locked-positions'),
  challenge: (req: ChallengeRequest) => api<Challenge>('/api/online/challenges', { method: 'POST', body: json(req) }),
  accept: (id: number) => api<OnlineGame>(`/api/online/challenges/${id}/accept`, { method: 'POST' }),
  decline: (id: number) => api<void>(`/api/online/challenges/${id}/decline`, { method: 'POST' }),
  cancel: (id: number) => api<void>(`/api/online/challenges/${id}/cancel`, { method: 'POST' }),
  /** With {@code since} (the version the page has): undefined if nothing has changed since. */
  get: (id: number, since?: number) =>
    api<OnlineGame | undefined>(since === undefined ? `/api/online/games/${id}` : `/api/online/games/${id}?since=${since}`),
  /** {@code ply}: the number of half-moves on the board when the move was made; {@code thinkMs}: by this device's clock. */
  move: (id: number, uci: string, ply: number, thinkMs?: number) =>
    api<OnlineGame>(`/api/online/games/${id}/moves`, { method: 'POST', body: json({ uci, ply, thinkMs }) }),
  resign: (id: number) => api<OnlineGame>(`/api/online/games/${id}/resign`, { method: 'POST' }),
  abort: (id: number) => api<OnlineGame>(`/api/online/games/${id}/abort`, { method: 'POST' }),
  offerDraw: (id: number) => api<OnlineGame>(`/api/online/games/${id}/offer-draw`, { method: 'POST' }),
  acceptDraw: (id: number) => api<OnlineGame>(`/api/online/games/${id}/accept-draw`, { method: 'POST' }),
  declineDraw: (id: number) => api<OnlineGame>(`/api/online/games/${id}/decline-draw`, { method: 'POST' }),
  rematch: (id: number) => api<Challenge>(`/api/online/games/${id}/rematch`, { method: 'POST' }),
  chat: (id: number, text: string) => api<OnlineGame>(`/api/online/games/${id}/chat`, { method: 'POST', body: json({ text }) }),
}

export const puzzlesApi = {
  /** A puzzle near your rating that you haven't seen; optionally of one theme. */
  next: (theme?: string) => api<Puzzle>(theme ? `/api/puzzles/next?theme=${encodeURIComponent(theme)}` : '/api/puzzles/next'),
  /** Your try at a puzzle; only the first try at each puzzle is rated. */
  attempt: (id: string, solved: boolean, seconds: number) =>
    api<PuzzleAttemptResult>(`/api/puzzles/${encodeURIComponent(id)}/attempt`, { method: 'POST', body: json({ solved, seconds }) }),
  me: () => api<PuzzleStats>('/api/puzzles/me'),
  themes: () => api<PuzzleTheme[]>('/api/puzzles/themes'),
  daily: () => api<DailyPuzzle>('/api/puzzles/daily'),
  leaderboard: () => api<PuzzleLeaderboard>('/api/puzzles/leaderboard'),
  startRush: (mode: RushMode) => api<RushRun>('/api/puzzles/rush', { method: 'POST', body: json({ mode }) }),
  /** Every puzzle played, in order; the server checks it against the run. */
  finishRush: (id: number, results: RushAnswer[]) =>
    api<RushResult>(`/api/puzzles/rush/${id}/finish`, { method: 'POST', body: json({ results }) }),
}

export const improveApi = {
  overview: () => api<ImproveOverview>('/api/improve'),
  attempt: (gameId: number, ply: number, solved: boolean) =>
    api<Mistake>(`/api/improve/${gameId}/${ply}/attempt`, { method: 'POST', body: json({ solved }) }),
}
