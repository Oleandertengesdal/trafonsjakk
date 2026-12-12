import { QueryClient } from '@tanstack/react-query'
import { describe, expect, it } from 'vitest'
import type { Lobby, OnlineGame } from './types'
import { LOBBY_KEY, lobbyWithGame, lobbyWithoutChallenge, syncLobby } from './lobbyCache'

const me = { id: 1, username: 'kari', realName: 'Kari', rating: 1500, rd: 50, provisional: false }
const ola = { id: 2, username: 'ola', realName: 'Ola', rating: 1500, rd: 50, provisional: false }

function game(id: number, over: Partial<OnlineGame> = {}): OnlineGame {
  return {
    id,
    white: me,
    black: ola,
    rated: true,
    timeControl: { kind: 'DAILY', initialSeconds: 0, incrementSeconds: 0, daysPerMove: 3, label: '3d' },
    status: 'ACTIVE',
    result: null,
    endReason: null,
    moves: '',
    plies: 0,
    lastMove: null,
    fen: 'rnbqkbnr/pppppppp/8/8/8/8/PPPPPPPP/RNBQKBNR w KQkq - 0 1',
    turn: 'WHITE',
    clock: { whiteMs: 0, blackMs: 0, running: true, toMove: 'WHITE', serverTime: '', firstMoveBy: null, deadline: null },
    drawOfferBy: null,
    myColour: 'WHITE',
    canAbort: false,
    gameId: null,
    ratingChange: null,
    stakes: null,
    chat: [],
    startedAt: '',
    endedAt: null,
    version: 0,
    tournament: null,
    ...over,
  }
}

const live = (id: number, over: Partial<OnlineGame> = {}) =>
  game(id, { timeControl: { kind: 'LIVE', initialSeconds: 180, incrementSeconds: 2, daysPerMove: 0, label: '3+2' }, ...over })

function lobby(over: Partial<Lobby> = {}): Lobby {
  return { challengesToMe: [], myChallenges: [], openChallenges: [], myGames: [], myTurn: [], playing: [], recent: [], ...over }
}

describe('lobbyWithGame', () => {
  it('takes a game off "your move" the moment you have moved', () => {
    const before = lobby({ myGames: [game(7)], myTurn: [game(7)], playing: [game(7)] })
    const after = lobbyWithGame(before, game(7, { plies: 1, turn: 'BLACK', version: 1 }))
    expect(after.myTurn).toEqual([])
    expect(after.myGames[0].turn).toBe('BLACK')
    expect(after.playing[0].plies).toBe(1)
  })

  it('puts a game on "your move" when the opponent has moved, clock games first', () => {
    const before = lobby({ myGames: [game(7, { turn: 'BLACK' }), live(8)], myTurn: [live(8)] })
    const after = lobbyWithGame(before, game(7, { plies: 2, turn: 'WHITE', version: 2 }))
    expect(after.myTurn.map((g) => g.id)).toEqual([8, 7])
    expect(lobbyWithGame(after, live(9)).myTurn.map((g) => g.id)).toEqual([8, 9, 7])
  })

  it('moves a game that ended from the games being played to the recent ones', () => {
    const before = lobby({ myGames: [game(7)], myTurn: [game(7)], playing: [game(7)], recent: [game(3, { status: 'FINISHED' })] })
    const after = lobbyWithGame(before, game(7, { status: 'FINISHED', result: 'BLACK_WIN', endReason: 'RESIGNATION' }))
    expect(after.myTurn).toEqual([])
    expect(after.myGames).toEqual([])
    expect(after.playing).toEqual([])
    expect(after.recent.map((g) => g.id)).toEqual([7, 3])
  })

  it('leaves the lists alone for a game someone else plays, except to update it', () => {
    const watched = game(5, { myColour: null })
    const before = lobby({ playing: [watched] })
    const after = lobbyWithGame(before, { ...watched, plies: 3, turn: 'BLACK' })
    expect(after.myTurn).toEqual([])
    expect(after.myGames).toEqual([])
    expect(after.playing[0].plies).toBe(3)
  })

  it('ignores an answer older than what the lobby already has', () => {
    const before = lobby({ myGames: [game(7, { version: 5, turn: 'BLACK' })] })
    expect(lobbyWithGame(before, game(7, { version: 4 }))).toBe(before)
  })
})

describe('syncLobby', () => {
  it('updates the cached lobby, and leaves it alone if there is none yet', () => {
    const qc = new QueryClient()
    syncLobby(qc, game(7))
    expect(qc.getQueryData(LOBBY_KEY)).toBeUndefined()
    qc.setQueryData(LOBBY_KEY, lobby({ myGames: [game(7)], myTurn: [game(7)] }))
    syncLobby(qc, game(7, { plies: 1, turn: 'BLACK', version: 1 }))
    expect(qc.getQueryData<Lobby>(LOBBY_KEY)?.myTurn).toEqual([])
  })
})

describe('lobbyWithoutChallenge', () => {
  it('takes the challenge out of whichever list it is in, and nothing else', () => {
    const challenge = (id: number) => ({ id }) as Lobby['challengesToMe'][number]
    const lobby = {
      challengesToMe: [challenge(1), challenge(2)],
      myChallenges: [challenge(3)],
      openChallenges: [challenge(4)],
      myGames: [],
      myTurn: [],
      playing: [],
      recent: [],
    } as Lobby
    expect(lobbyWithoutChallenge(lobby, 2).challengesToMe.map((c) => c.id)).toEqual([1])
    expect(lobbyWithoutChallenge(lobby, 3).myChallenges).toEqual([])
    expect(lobbyWithoutChallenge(lobby, 9)).toEqual(lobby)
  })
})
