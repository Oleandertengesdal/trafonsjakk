// The lobby (online games: whose move it is, challenges) feeds the home page, the Play page and the badge
// on Play in the navigation. It's fetched every 30 s; a game page knows sooner. Without this, "your move"
// would stay up for up to a minute after you had moved, and show up late after the opponent had.
import type { QueryClient } from '@tanstack/react-query'
import type { Lobby, OnlineGame } from './types'

export const LOBBY_KEY = ['online', 'lobby'] as const

const myMove = (g: OnlineGame) => g.status === 'ACTIVE' && g.myColour !== null && g.turn === g.myColour

function replace(list: OnlineGame[], game: OnlineGame): OnlineGame[] {
  return list.map((g) => (g.id === game.id ? game : g))
}

/** The lobby with a newer state of one game in it. Unchanged if the lobby already has a newer one. */
export function lobbyWithGame(lobby: Lobby, game: OnlineGame): Lobby {
  const known = [...lobby.myGames, ...lobby.playing, ...lobby.myTurn].find((g) => g.id === game.id)
  if (known && known.version > game.version) return lobby
  const active = game.status === 'ACTIVE'
  const mine = game.myColour !== null

  let myTurn = lobby.myTurn.filter((g) => g.id !== game.id)
  if (myMove(game)) {
    // Clock games first, as the server sorts them
    const live = game.timeControl.kind === 'LIVE'
    const at = live ? myTurn.findIndex((g) => g.timeControl.kind !== 'LIVE') : -1
    myTurn = at < 0 ? [...myTurn, game] : [...myTurn.slice(0, at), game, ...myTurn.slice(at)]
  }
  const ended = !active && mine && !lobby.recent.some((g) => g.id === game.id)
  return {
    ...lobby,
    myTurn,
    myGames: active ? replace(lobby.myGames, game) : lobby.myGames.filter((g) => g.id !== game.id),
    playing: active ? replace(lobby.playing, game) : lobby.playing.filter((g) => g.id !== game.id),
    recent: ended ? [game, ...lobby.recent] : replace(lobby.recent, game),
  }
}

/** Puts a game we just got into the cached lobby (if there is one), so every "your move" is right at once. */
export function syncLobby(qc: QueryClient, game: OnlineGame) {
  qc.setQueryData<Lobby>(LOBBY_KEY, (lobby) => (lobby ? lobbyWithGame(lobby, game) : lobby))
}

/** The lobby without one challenge (declined, withdrawn or taken). */
export function lobbyWithoutChallenge(lobby: Lobby, id: number): Lobby {
  const keep = (c: { id: number }) => c.id !== id
  return {
    ...lobby,
    challengesToMe: lobby.challengesToMe.filter(keep),
    myChallenges: lobby.myChallenges.filter(keep),
    openChallenges: lobby.openChallenges.filter(keep),
  }
}
