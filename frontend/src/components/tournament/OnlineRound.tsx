// An online tournament's round being played: one live card per pairing (the position, whose move it is and the
// clocks or the deadline, or how it ended), your own game first and marked, each card opening the game. The
// tournament page polls, so the cards follow the games.
import { Link } from 'react-router'
import { ChevronRight, Trophy } from 'lucide-react'
import type { Colour, Match, MatchOnline, PlayerRef, TimeControl, TournamentDetail } from '../../api/types'
import { useAuth } from '../../auth/AuthProvider'
import { useI18n } from '../../i18n/I18nProvider'
import { roundName } from '../../i18n/rounds'
import { cn } from '../../lib/cn'
import { plainName } from '../../lib/names'
import { useNow } from '../../lib/useNow'
import MiniBoard from '../chess/MiniBoard'
import { PlayerName } from '../chess/PlayerName'
import { ClockFace } from '../play/WatchCards'
import { Panel } from '../ui/Panel'

const RESULT = { WHITE_WIN: '1–0', BLACK_WIN: '0–1', DRAW: '½–½' } as const

export function OnlineRound({ detail: d, receivedAt }: { detail: TournamentDetail; receivedAt: number }) {
  const { me } = useAuth()
  const { t } = useI18n()
  const td = t.tournamentDetail
  const round = d.summary.onlineRound
  const tc = d.summary.timeControl
  const daily = tc?.kind === 'DAILY'
  // Daily deadlines are shown as "in 2 days": a minute is precise enough
  const now = useNow(daily, 60_000)
  if (round === null || !tc) return null
  const matches = d.rounds.find((r) => r.number === round)?.matches ?? []
  const mine = (m: Match) => !!me && (m.white?.id === me.id || m.black?.id === me.id)
  const games = matches.filter((m) => m.status !== 'BYE' && m.white && m.black).sort((a, b) => Number(mine(b)) - Number(mine(a)))
  // Round-robin with an odd number: whoever isn't paired rests; Swiss and knockout have bye pairings
  const paired = new Set(matches.flatMap((m) => [m.white?.id, m.black?.id]))
  const resting = [
    ...matches.filter((m) => m.status === 'BYE' && m.white).map((m) => m.white!),
    ...(d.summary.format === 'ROUND_ROBIN' ? d.participants.filter((p) => !paired.has(p.player.id) && !p.withdrawn).map((p) => p.player) : []),
  ]
  const name = roundName(t, d.summary.format, round, d.totalRounds)

  return (
    <Panel
      title={td.liveRound(name)}
      icon={<Trophy />}
      action={
        d.summary.status === 'IN_PROGRESS' && (
          <span className="flex items-center gap-1.5 text-[0.8125rem] text-muted">
            <span aria-hidden className="relative flex size-2">
              <span className="absolute inline-flex size-full rounded-full bg-win/60 motion-safe:animate-ping" />
              <span className="relative inline-flex size-2 rounded-full bg-win" />
            </span>
            {td.liveUpdates}
          </span>
        )
      }
    >
      <ul className="grid grid-cols-1 gap-3 px-3 pt-2 pb-3 sm:grid-cols-2 sm:px-5 sm:pb-5 xl:grid-cols-3">
        {games.map((m) => (
          <GameCard key={m.id} match={m} tc={tc} mine={mine(m)} receivedAt={receivedAt} now={now} />
        ))}
      </ul>
      {resting.length > 0 && (
        <p className="px-5 pb-4 text-[0.875rem] text-muted [overflow-wrap:anywhere]">{td.restsThisRound(resting.map((p) => plainName(p.realName)).join(', '))}</p>
      )}
    </Panel>
  )
}

function GameCard({ match: m, tc, mine, receivedAt, now }: { match: Match; tc: TimeControl; mine: boolean; receivedAt: number; now: number }) {
  const { me } = useAuth()
  const { t } = useI18n()
  const td = t.tournamentDetail
  const g = m.online
  const myColour: Colour | null = mine && me ? (g ? (g.white.id === me.id ? 'WHITE' : 'BLACK') : m.white?.id === me.id ? 'WHITE' : 'BLACK') : null
  const active = g?.status === 'ACTIVE'
  const myTurn = active && myColour !== null && g.turn === myColour
  const white = g?.white ?? m.white!
  const black = g?.black ?? m.black!
  const body = (
    <>
      {g ? (
        <MiniBoard fen={g.fen} lastMove={g.lastMove} orientation={myColour ?? 'WHITE'} label={t.watch.board(white.realName, black.realName)} className="w-[5.5rem] shrink-0 sm:w-24" />
      ) : (
        <span aria-hidden className="aspect-square w-[5.5rem] shrink-0 rounded-md bg-raised sm:w-24" />
      )}
      <span className="flex min-w-0 flex-1 flex-col gap-1.5">
        {mine && <span className="text-[0.75rem] font-semibold tracking-wide text-accent uppercase">{td.yourGame}</span>}
        <PlayerRow game={g} tc={tc} colour="WHITE" player={white} receivedAt={receivedAt} />
        <PlayerRow game={g} tc={tc} colour="BLACK" player={black} receivedAt={receivedAt} />
        <Status match={m} game={g} now={now} />
      </span>
    </>
  )
  // The link's name is what the card shows (players, clocks, how it stands), read in order
  return (
    <li className="min-w-0">
      {g ? (
        <Link
          to={`/play/${g.id}`}
          className={cn(
            'group lift flex h-full flex-col gap-3 rounded-panel border bg-surface p-3 shadow-panel',
            mine ? 'border-brand ring-1 ring-brand/40' : 'border-line hover:border-accent/50',
          )}
        >
          <span className="flex items-start gap-3">
            {body}
            {!(mine && active) && <span className="sr-only">{mine ? td.play : td.watchGame}</span>}
          </span>
          {mine && active && (
            <span
              className={cn(
                'flex items-center justify-center gap-1 self-stretch rounded-full px-3.5 py-2 text-[0.9375rem] font-semibold transition-transform duration-(--dur-base) ease-standard group-active:scale-(--press-scale)',
                myTurn ? 'bg-brand text-on-accent' : 'bg-ink text-page',
              )}
            >
              {myTurn ? td.yourMove : td.play}
              <ChevronRight aria-hidden className="size-4" />
            </span>
          )}
        </Link>
      ) : (
        <div className="flex h-full items-start gap-3 rounded-panel border border-line bg-surface p-3">{body}</div>
      )}
    </li>
  )
}

function PlayerRow({ game: g, tc, colour, player, receivedAt }: { game: MatchOnline | null; tc: TimeControl; colour: Colour; player: PlayerRef; receivedAt: number }) {
  const toMove = g?.status === 'ACTIVE' && g.turn === colour
  const won = g?.result === (colour === 'WHITE' ? 'WHITE_WIN' : 'BLACK_WIN')
  return (
    <span className="flex min-w-0 items-center gap-2">
      <span aria-hidden className={cn('size-2.5 shrink-0 rounded-full border border-muted', colour === 'WHITE' ? 'bg-white' : 'bg-neutral-800')} />
      <PlayerName name={player.realName} fit="line" nickname="hide" className={cn('min-w-0 flex-1 text-[0.9375rem]', toMove || won ? 'font-semibold' : 'text-muted')} />
      {g?.status === 'ACTIVE' && tc.kind === 'LIVE' && (
        <ClockFace game={{ ...g, timeControl: tc }} colour={colour} receivedAt={receivedAt} textSize="text-[0.9375rem]" />
      )}
    </span>
  )
}

function Status({ match: m, game: g, now }: { match: Match; game: MatchOnline | null; now: number }) {
  const { t, f } = useI18n()
  const td = t.tournamentDetail
  const extra = g && g.number > 1 ? (g.armageddon ? td.armageddon : td.replayGame(g.number - 1)) : null
  let text: string
  let tone = 'text-muted'
  const nameOf = (c: 'WHITE' | 'BLACK') => plainName((c === 'WHITE' ? m.white : m.black)?.realName ?? '')
  if (!g) {
    // Decided without a game: a player withdrew before the round started
    text = m.forfeit === 'BOTH' ? td.bothWithdrew : m.forfeit ? td.withdrewForfeit(nameOf(m.forfeit)) : '–'
    if (m.forfeit) tone = 'font-medium text-ink'
  } else if (g.status === 'ACTIVE') {
    const who = plainName((g.turn === 'WHITE' ? g.white : g.black).realName)
    text = g.clock.firstMoveBy ? td.firstMoveWait(who) : td.toMove(who)
    if (g.clock.deadline) text += ` · ${td.moveBy(f.relative(g.clock.deadline, now))}`
  } else if (m.forfeit === 'BOTH' || (g.status === 'ABORTED' && g.endReason === 'FORFEIT')) {
    text = td.neitherShowed
    tone = 'text-loss'
  } else if (g.result) {
    const loser = plainName((g.result === 'WHITE_WIN' ? g.black : g.white).realName)
    const reason =
      g.endReason === 'FORFEIT' ? td.forfeitBy(loser) : g.endReason === 'WITHDREW' ? td.withdrewFrom(loser) : g.endReason ? t.play.endReasons[g.endReason] : ''
    text = `${RESULT[g.result]}${reason ? ` · ${reason}` : ''}`
    tone = 'font-medium text-ink'
  } else {
    text = t.play.aborted
  }
  return (
    <span className="flex flex-col text-[0.8125rem] leading-snug">
      <span className={cn('[overflow-wrap:anywhere]', tone)}>{text}</span>
      {extra && <span className="text-gold">{extra}</span>}
    </span>
  )
}
