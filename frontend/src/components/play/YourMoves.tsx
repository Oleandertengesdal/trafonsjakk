// On the home page, first of all: the online games where it's your move (daily ones especially, which are
// easy to forget), each with its position and how long you have, and challenges waiting for an answer.
import { Link } from 'react-router'
import { ChevronRight, Swords } from 'lucide-react'
import type { Challenge, OnlineGame } from '../../api/types'
import { useI18n } from '../../i18n/I18nProvider'
import { cn } from '../../lib/cn'
import { useNow } from '../../lib/useNow'
import { URGENT_MS } from './waiting'
import MiniBoard from '../chess/MiniBoard'
import { PlayerName } from '../chess/PlayerName'
import { plainName } from '../../lib/names'
import { tournamentGameLabel } from '../../i18n/rounds'


export interface YourMovesProps {
  /** Games where it's your move. */
  games: OnlineGame[]
  /** Challenges to you, waiting for an answer. */
  challenges: Challenge[]
}

export function YourMoves({ games, challenges }: YourMovesProps) {
  const p = useI18n().t.play
  const now = useNow(games.length > 0, 60_000)
  if (games.length === 0 && challenges.length === 0) return null
  const title = games.length > 0 ? p.yourMovesTitle(games.length) : p.challengesTitle(challenges.length)

  return (
    <section aria-label={title} className="overflow-hidden rounded-panel border border-line bg-surface shadow-panel">
      <h2 className="flex items-center gap-2.5 bg-accent-soft px-5 py-3 font-display text-[1.0625rem] font-bold text-accent">
        <WaitingDot />
        {title}
      </h2>
      <ul className="divide-y divide-line">
        {games.map((g) => (
          <YourMoveRow key={`g${g.id}`} game={g} now={now} />
        ))}
        {challenges.map((c) => (
          <li key={`c${c.id}`} className="flex items-center gap-4 px-5 py-3.5">
            <Swords aria-hidden className="size-5 shrink-0 text-muted" />
            <span className="min-w-0 flex-1">
              <span className="block font-medium [overflow-wrap:anywhere]">{p.challengedYou(plainName(c.createdBy.realName))}</span>
              <span className="mt-0.5 block text-[0.8125rem] text-muted">{c.timeControl.kind === 'DAILY' ? p.dailyLabel(c.timeControl.daysPerMove) : c.timeControl.label}</span>
            </span>
            <Link to="/play" className="tap hit-target relative shrink-0 rounded-control bg-brand px-3.5 py-1.5 text-[0.875rem] font-medium text-on-accent hover:bg-brand-hover">
              {p.answerChallenge}
            </Link>
          </li>
        ))}
      </ul>
    </section>
  )
}

/** The one red dot that means something waits for you. */
export function WaitingDot() {
  return (
    <span aria-hidden className="relative flex size-2">
      <span className="absolute inline-flex size-full rounded-full bg-brand/60 motion-safe:animate-ping" />
      <span className="relative inline-flex size-2 rounded-full bg-brand" />
    </span>
  )
}

/** A game where it's your move: the position from your side, the opponent, how long you have, Play. */
export function YourMoveRow({ game: g, now }: { game: OnlineGame; now: number }) {
  const { t, f } = useI18n()
  const p = t.play
  const opponent = g.myColour === 'WHITE' ? g.black : g.white
  const deadline = g.clock.deadline
  const urgent = deadline === null || Date.parse(deadline) - now < URGENT_MS
  return (
    <li>
      <Link
        to={`/play/${g.id}`}
        aria-label={`${p.playMove}: ${opponent.realName}`}
        className="group row flex items-center gap-3 px-4 py-3.5 sm:gap-4 sm:px-5"
      >
        <MiniBoard
          fen={g.fen}
          orientation={g.myColour ?? 'WHITE'}
          lastMove={g.lastMove}
          label={p.positionOf(opponent.realName)}
          className="w-14 shrink-0 sm:w-20"
        />
        <span className="min-w-0 flex-1">
          <PlayerName name={opponent.realName} fit="clamp" nickname="below" className="font-medium" />
          {g.tournament && <span className="mt-0.5 block text-[0.8125rem] font-medium [overflow-wrap:anywhere]">{tournamentGameLabel(t, g.tournament)}</span>}
          <span className="mt-0.5 block text-[0.8125rem] text-muted">
            {g.timeControl.kind === 'DAILY' ? p.dailyLabel(g.timeControl.daysPerMove) : g.timeControl.label}
            {' · '}
            <span data-urgent={urgent} className={cn(urgent && 'font-medium text-loss')}>
              {deadline === null ? p.clockRunning : p.moveBy(f.relative(deadline, now))}
            </span>
          </span>
        </span>
        <span className="flex shrink-0 items-center gap-1 rounded-control bg-brand px-3.5 py-1.5 text-[0.875rem] font-medium text-on-accent transition-[background-color,scale] duration-(--dur-quick) ease-standard group-hover:bg-brand-hover group-active:scale-(--press-scale)">
          {p.playMove}
          <ChevronRight aria-hidden className="size-4" />
        </span>
      </Link>
    </li>
  )
}
