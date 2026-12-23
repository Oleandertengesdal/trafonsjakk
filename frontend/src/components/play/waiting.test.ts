import { describe, expect, it } from 'vitest'
import type { Challenge, Lobby, OnlineGame } from '../../api/types'
import { waitingFor } from './waiting'

const ola = { id: 2, username: 'ola', realName: 'Ola Hansen', rating: 1500, rd: 50, provisional: false }
const per = { id: 3, username: 'per', realName: 'Per Lie', rating: 1500, rd: 50, provisional: false }
const kari = { id: 1, username: 'kari', realName: 'Kari', rating: 1500, rd: 50, provisional: false }
const HOUR = 3_600_000
const NOW = Date.parse('2026-12-08T12:00:00Z')

function game(id: number, over: Partial<OnlineGame> = {}): OnlineGame {
  return {
    id,
    white: kari,
    black: ola,
    rated: true,
    timeControl: { kind: 'DAILY', initialSeconds: 0, incrementSeconds: 0, daysPerMove: 3, label: '3d' },
    status: 'ACTIVE',
    result: null,
    endReason: null,
    moves: '',
    plies: 0,
    lastMove: null,
    fen: '',
    turn: 'WHITE',
    clock: { whiteMs: 0, blackMs: 0, running: true, toMove: 'WHITE', serverTime: '', firstMoveBy: null, deadline: new Date(NOW + 30 * HOUR).toISOString() },
    drawOfferBy: null,
    myColour: 'WHITE',
    canAbort: false,
    gameId: null,
    ratingChange: null,
    stakes: null,
    chat: [],
    startedAt: '',
    endedAt: null,
    version: 1,
    tournament: null,
    ...over,
  }
}
const live = (id: number, over: Partial<OnlineGame> = {}) =>
  game(id, { timeControl: { kind: 'LIVE', initialSeconds: 180, incrementSeconds: 2, daysPerMove: 0, label: '3+2' }, ...over, clock: { ...game(id).clock, deadline: null } })

const challenge = (id: number): Challenge => ({
  id,
  createdBy: per,
  opponent: kari,
  colour: 'RANDOM',
  rated: false,
  timeControl: { kind: 'LIVE', initialSeconds: 300, incrementSeconds: 3, daysPerMove: 0, label: '5+3' },
  createdAt: '',
  expiresAt: '',
})

function lobby(over: Partial<Lobby> = {}): Lobby {
  return { challengesToMe: [], myChallenges: [], openChallenges: [], myGames: [], myTurn: [], playing: [], recent: [], ...over }
}

describe('waitingFor', () => {
  it('is nothing when nothing waits', () => {
    expect(waitingFor(lobby(), '/games', NOW)).toBeNull()
    expect(waitingFor(undefined, '/games', NOW)).toBeNull()
  })

  it('one game: its opponent, its deadline, straight to the board', () => {
    expect(waitingFor(lobby({ myTurn: [game(7)] }), '/games', NOW)).toEqual({
      games: 1,
      challenges: 0,
      opponent: 'Ola Hansen',
      deadline: new Date(NOW + 30 * HOUR).toISOString(),
      clockRunning: false,
      urgent: false,
      challenger: null,
      to: '/play/7',
      tournament: null,
    })
  })

  it('one tournament game: which tournament it is', () => {
    const ref = { id: 4, name: 'Julecupen', format: 'SWISS' as const, matchId: 3, round: 2, totalRounds: 3, game: 1, armageddon: false }
    expect(waitingFor(lobby({ myTurn: [game(7, { tournament: ref })] }), '/games', NOW)?.tournament).toEqual(ref)
  })

  it('several things: a count, and the Play page', () => {
    const w = waitingFor(lobby({ myTurn: [game(7), game(8)], challengesToMe: [challenge(4)] }), '/games', NOW)!
    expect(w).toMatchObject({ games: 2, challenges: 1, to: '/play', opponent: null })
  })

  it('a clock game waiting is urgent, and comes first', () => {
    const w = waitingFor(lobby({ myTurn: [live(9, { white: kari, black: per })] }), '/games', NOW)!
    expect(w).toMatchObject({ clockRunning: true, urgent: true, opponent: 'Per Lie', to: '/play/9' })
  })

  it('a daily deadline less than 12 hours away is urgent', () => {
    const soon = game(7, { clock: { ...game(7).clock, deadline: new Date(NOW + 5 * HOUR).toISOString() } })
    expect(waitingFor(lobby({ myTurn: [soon] }), '/games', NOW)?.urgent).toBe(true)
  })

  it('only a challenge: who, and the Play page to answer it', () => {
    expect(waitingFor(lobby({ challengesToMe: [challenge(4)] }), '/games', NOW)).toMatchObject({ games: 0, challenges: 1, challenger: 'Per Lie', to: '/play' })
  })

  it('is not shown where it would repeat what the page says', () => {
    const l = lobby({ myTurn: [game(7)] })
    expect(waitingFor(l, '/', NOW)).toBeNull() // the home page has its own card
    expect(waitingFor(l, '/play', NOW)).toBeNull()
    expect(waitingFor(l, '/play/7', NOW)).toBeNull() // that game is open
    // During a clock game of your own nothing but another running clock interrupts
    const playing = lobby({ myTurn: [game(7)], myGames: [live(9, { turn: 'BLACK' })], challengesToMe: [challenge(4)] })
    expect(waitingFor(playing, '/play/9', NOW)).toBeNull()
    expect(waitingFor(playing, '/games', NOW)).not.toBeNull()
    expect(waitingFor({ ...playing, myTurn: [live(10)] }, '/play/9', NOW)?.clockRunning).toBe(true)
    const ended = (minutes: number) => ({ ...playing, myGames: [], recent: [live(9, { status: 'FINISHED', endedAt: new Date(NOW - minutes * 60_000).toISOString() })] })
    expect(waitingFor(ended(1), '/play/9', NOW)).toBeNull()
    expect(waitingFor(playing, '/live/3', NOW)).toBeNull()
    expect(waitingFor(ended(5), '/play/9', NOW)).not.toBeNull()
    // On another game's page it is shown
    expect(waitingFor(l, '/play/8', NOW)?.to).toBe('/play/7')
    // A second game still waits while you look at the first
    expect(waitingFor(lobby({ myTurn: [game(7), game(8)] }), '/play/7', NOW)).toMatchObject({ games: 1, to: '/play/8' })
  })
})
