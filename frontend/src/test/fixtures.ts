import type { Game, Match, PlayerRef, TournamentSummary } from '../api/types'

export const player = (id: number, realName: string): PlayerRef => ({
  id,
  username: realName.toLowerCase().replace(/\s+/g, '_'),
  realName,
  rating: 1500,
  rd: 200,
  provisional: true,
})

export const kari = player(1, 'Kari Nordmann')
export const ola = player(2, 'Ola Hansen')

export function pendingGame(overrides: Partial<Game> = {}): Game {
  return {
    id: 42,
    white: kari,
    black: ola,
    result: 'WHITE_WIN',
    status: 'PENDING',
    playedAt: '2026-05-01T18:00:00Z',
    createdAt: '2026-05-01T18:30:00Z',
    reportedBy: kari,
    confirmedBy: null,
    confirmedAt: null,
    autoConfirmAt: '2026-05-03T18:30:00Z',
    opening: null,
    eco: null,
    notes: null,
    moves: null,
    disputeReason: null,
    tournament: null,
    ratingChange: null,
    canConfirm: false,
    canDispute: false,
    canWithdraw: false,
    canEditMoves: false,
    commentCount: 0,
    kudosCount: 0,
    kudosGivenByMe: false,
    canGiveKudos: false,
    mode: 'OTB',
    timeControl: null,
    ...overrides,
  }
}

/** A tournament's summary, over the board unless the overrides say otherwise. */
export function tournamentSummary(overrides: Partial<TournamentSummary> = {}): TournamentSummary {
  return {
    id: 4,
    name: 'Julecupen',
    format: 'SWISS',
    status: 'IN_PROGRESS',
    doubleRoundRobin: false,
    swissRounds: 3,
    participantCount: 4,
    createdBy: kari,
    winner: null,
    createdAt: '2026-11-01T18:00:00Z',
    startedAt: '2026-11-01T18:00:00Z',
    completedAt: null,
    mode: 'OTB',
    timeControl: null,
    rated: false,
    autoAdvance: false,
    startsAt: null,
    autoStart: false,
    onlineRound: null,
    ...overrides,
  }
}

/** The fields a pairing has besides its players and result. */
export const matchDefaults = { games: [], openGameId: null, needsReplay: false, forfeit: null, onlineGameId: null, online: null } satisfies Partial<Match>
