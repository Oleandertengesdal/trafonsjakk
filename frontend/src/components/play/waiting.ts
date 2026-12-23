// What's waiting for you online (your move, challenges to answer), boiled down for the bar shown on every
// page: one game goes straight to its board, more go to the Play page. Not shown where the page already
// says it (home, Play, the game you're looking at).
import type { Lobby, TournamentGameRef } from '../../api/types'

/** A daily move due sooner than this is urgent. */
export const URGENT_MS = 12 * 3_600_000

/** A clock game that ended less than this long ago still keeps the bar away on its own page. */
const JUST_ENDED_MS = 2 * 60_000

export interface Waiting {
  /** Games where it's your move (other than the one open on screen). */
  games: number
  challenges: number
  /** The opponent, when exactly one game waits. */
  opponent: string | null
  /** The tournament of that one game, if it's a tournament game. */
  tournament: TournamentGameRef | null
  /** The soonest daily deadline among the games, if any. */
  deadline: string | null
  /** A clock game waits for your move: your clock is running. */
  clockRunning: boolean
  urgent: boolean
  /** Who challenges you, when there's exactly one challenge and no game. */
  challenger: string | null
  to: string
}

export function waitingFor(lobby: Lobby | undefined, pathname: string, now: number): Waiting | null {
  if (!lobby || pathname === '/' || pathname === '/play') return null
  const open = /^\/play\/(\d+)$/.exec(pathname)?.[1]
  const games = lobby.myTurn.filter((g) => String(g.id) !== open)
  // In the middle of a clock game of your own, only another running clock may interrupt: the bar would push the
  // board down under your finger. The badge on Play still counts the rest.
  // Nor in the first minutes after it, while the result is on the screen.
  const inClockGame =
    open !== undefined &&
    [...lobby.myTurn, ...lobby.myGames, ...lobby.recent].some(
      (g) => String(g.id) === open && g.timeControl.kind === 'LIVE' && (g.status === 'ACTIVE' || (g.endedAt !== null && now - Date.parse(g.endedAt) < JUST_ENDED_MS)),
    )
  // The same while a game over the board is followed or recorded: the board stays where it is
  if ((inClockGame || /^\/live\/\d+$/.test(pathname)) && !games.some((g) => g.timeControl.kind === 'LIVE')) return null
  const challenges = lobby.challengesToMe
  if (games.length === 0 && challenges.length === 0) return null

  const clockRunning = games.some((g) => g.timeControl.kind === 'LIVE')
  const deadlines = games.map((g) => g.clock.deadline).filter((d): d is string => d !== null).sort()
  const deadline = deadlines[0] ?? null
  const urgent = clockRunning || (deadline !== null && Date.parse(deadline) - now < URGENT_MS)
  const single = games.length === 1 && challenges.length === 0 ? games[0] : null
  return {
    games: games.length,
    challenges: challenges.length,
    opponent: single ? (single.myColour === 'WHITE' ? single.black : single.white).realName : null,
    tournament: single?.tournament ?? null,
    deadline,
    clockRunning,
    urgent,
    challenger: games.length === 0 && challenges.length === 1 ? challenges[0].createdBy.realName : null,
    to: single ? `/play/${single.id}` : '/play',
  }
}
