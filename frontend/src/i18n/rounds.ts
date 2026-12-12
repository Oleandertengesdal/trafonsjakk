import type { TimeControl, TournamentFormat, TournamentGameRef } from '../api/types'
import type { Dict } from './en'

/** Round names are computed client-side so they follow the chosen language. */
export function roundName(t: Dict, format: TournamentFormat, round: number, totalRounds: number): string {
  if (format === 'SINGLE_ELIMINATION' && totalRounds > 0) {
    const fromEnd = totalRounds - round
    if (fromEnd === 0) return t.round.final
    if (fromEnd === 1) return t.round.semifinals
    if (fromEnd === 2) return t.round.quarterfinals
  }
  return t.round.numbered(round)
}

/** "Julecupen · Runde 2", with "· omspill 1" or "· armageddon" for knockout replays. */
export function tournamentGameLabel(t: Dict, ref: TournamentGameRef): string {
  const base = t.play.tournamentGame(ref.name, roundName(t, ref.format, ref.round, ref.totalRounds))
  if (ref.armageddon) return `${base} · ${t.play.armageddonShort}`
  return ref.game > 1 ? `${base} · ${t.play.replayN(ref.game - 1)}` : base
}

/** An online tournament's clock as a badge: "10+5", or "3 dager". */
export function clockLabel(t: Dict, tc: TimeControl): string {
  return tc.kind === 'DAILY' ? t.tournaments.onlineDays(tc.daysPerMove) : tc.label
}
