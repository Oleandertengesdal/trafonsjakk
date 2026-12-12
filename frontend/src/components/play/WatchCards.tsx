// The games on the Watch page: a clock game as a board with both clocks ticking, a daily game as a small
// board with whose move it is and the deadline. Positions and clocks only: no moves, no engine, no chat.
import { Link } from 'react-router'
import { Trophy } from 'lucide-react'
import type { Colour, PlayerRef, WatchGame } from '../../api/types'
import { useI18n } from '../../i18n/I18nProvider'
import { cn } from '../../lib/cn'
import { formatClock, isLow, remainingMs } from '../../lib/onlineClock'
import { useNow } from '../../lib/useNow'
import { Avatar } from '../chess/Avatar'
import MiniBoard from '../chess/MiniBoard'
import { Rating } from '../chess/PlayerLink'
import { useClockLabel } from './useWatch'
import { tournamentGameLabel } from '../../i18n/rounds'

const other = (c: Colour): Colour => (c === 'WHITE' ? 'BLACK' : 'WHITE')
/** What a clock needs to know about a game (a watched game, or a tournament's live card). */
export type ClockGame = Pick<WatchGame, 'clock' | 'turn' | 'timeControl' | 'white' | 'black'>
const playerOf = (g: ClockGame, c: Colour): PlayerRef => (c === 'WHITE' ? g.white : g.black)

/** A clock game being played: both players with their clocks, the board between them. */
export function LiveWatchCard({ game: g, receivedAt }: { game: WatchGame; receivedAt: number }) {
  const { t } = useI18n()
  const w = t.watch
  const clockLabel = useClockLabel()(g)
  const bottom: Colour = g.myColour ?? 'WHITE'
  const top = other(bottom)
  const started = g.clock.firstMoveBy === null
  const toMove = playerOf(g, g.turn).realName
  return (
    <li className="min-w-0">
      <Link
        to={`/play/${g.id}`}
        aria-label={w.open(g.white.realName, g.black.realName, clockLabel, toMove)}
        className="group lift flex h-full flex-col gap-2 rounded-panel border border-line bg-surface p-3 shadow-panel hover:border-accent/50"
      >
        {g.tournament && <TournamentLine game={g} />}
        <PlayerLine game={g} colour={top} receivedAt={receivedAt} />
        <MiniBoard fen={g.fen} lastMove={g.lastMove} orientation={bottom} label={w.board(g.white.realName, g.black.realName)} />
        <PlayerLine game={g} colour={bottom} receivedAt={receivedAt} />
        <p className="flex flex-wrap items-center gap-x-2 gap-y-1 px-0.5 text-[0.8125rem] text-muted">
          <span className="font-medium text-ink">{clockLabel}</span>
          <span aria-hidden>·</span>
          <span>{g.rated ? w.rated : w.casual}</span>
          <span aria-hidden>·</span>
          <span>{started ? w.move(Math.floor(g.plies / 2) + 1) : w.notStarted}</span>
          {g.myColour && <span className="ml-auto rounded-full bg-brand px-2 py-0.5 text-[0.75rem] font-medium text-on-accent">{w.yours}</span>}
        </p>
      </Link>
    </li>
  )
}

/** The tournament a game is part of, above its card. */
function TournamentLine({ game: g }: { game: WatchGame }) {
  const { t } = useI18n()
  return (
    <p className="flex min-w-0 items-center gap-1.5 px-0.5 text-[0.8125rem] font-medium text-accent">
      <Trophy aria-hidden className="size-3.5 shrink-0" />
      <span className="truncate">{tournamentGameLabel(t, g.tournament!)}</span>
    </p>
  )
}

function PlayerLine({ game: g, colour, receivedAt }: { game: WatchGame; colour: Colour; receivedAt: number }) {
  const p = playerOf(g, colour)
  const toMove = g.turn === colour
  return (
    <div className="flex min-w-0 items-center gap-2.5">
      <Avatar name={p.realName} seed={p.username} size="sm" />
      <span className="min-w-0 flex-1 leading-tight">
        <span className={cn('block truncate text-[0.9375rem]', toMove ? 'font-semibold' : 'font-medium')} title={p.realName}>
          {p.realName}
        </span>
        <span className="text-[0.75rem] text-muted">
          <Rating value={p.rating} provisional={p.provisional} />
        </span>
      </span>
      <ClockFace game={g} colour={colour} receivedAt={receivedAt} />
    </div>
  )
}

/** One player's clock, counting down by itself while it's running (only the side to move ticks). */
export function ClockFace({ game: g, colour, receivedAt, textSize = 'text-lg' }: { game: ClockGame; colour: Colour; receivedAt: number; textSize?: string }) {
  const p = useI18n().t.play
  const ticking = g.clock.running && g.clock.toMove === colour && g.clock.firstMoveBy === null
  const now = useNow(ticking, 100)
  // A fresh answer can land between two ticks: never count from before it arrived
  const ms = remainingMs(g.clock, colour, receivedAt, Math.max(now, receivedAt))
  const toMove = g.turn === colour
  const low = toMove && isLow(ms, g.timeControl.initialSeconds)
  return (
    <span
      role="timer"
      aria-label={p.clockOf(playerOf(g, colour).realName)}
      className={cn(
        'shrink-0 rounded-md px-2 py-0.5 font-display font-semibold tabular-nums',
        textSize,
        toMove ? 'bg-ink text-page' : 'bg-raised text-muted',
        low && 'bg-loss text-on-accent',
      )}
    >
      {formatClock(ms)}
    </span>
  )
}

/** A daily game: a small board, who's who, whose move it is and until when. */
export function DailyWatchCard({ game: g, now }: { game: WatchGame; now: number }) {
  const { t, f } = useI18n()
  const w = t.watch
  const bottom: Colour = g.myColour ?? 'WHITE'
  const toMove = playerOf(g, g.turn).realName
  const label = `${t.play.days(g.timeControl.daysPerMove)}`
  return (
    <li className="min-w-0">
      <Link
        to={`/play/${g.id}`}
        aria-label={w.open(g.white.realName, g.black.realName, label, toMove)}
        className="row flex items-center gap-3 rounded-control p-2"
      >
        <MiniBoard
          fen={g.fen}
          lastMove={g.lastMove}
          orientation={bottom}
          label={w.board(g.white.realName, g.black.realName)}
          className="w-[4.75rem] shrink-0"
        />
        <span className="flex min-w-0 flex-1 flex-col gap-0.5 leading-tight">
          {(['WHITE', 'BLACK'] as const).map((c) => (
            <span key={c} className="flex min-w-0 items-center gap-1.5">
              <span aria-hidden className={cn('size-2.5 shrink-0 rounded-full border border-muted', c === 'WHITE' ? 'bg-white' : 'bg-neutral-800')} />
              <span className={cn('truncate text-[0.875rem]', g.turn === c ? 'font-semibold' : 'text-muted')} title={playerOf(g, c).realName}>
                {playerOf(g, c).realName}
              </span>
            </span>
          ))}
          <span className="mt-0.5 text-[0.75rem] text-muted">
            {w.toMove(toMove)}
            {g.clock.deadline && ` · ${w.moveBy(f.relative(g.clock.deadline, now))}`}
          </span>
          <span className="text-[0.75rem] text-faint">
            {label} · {w.move(Math.floor(g.plies / 2) + 1)}
            {g.myColour && ` · ${w.yours}`}
          </span>
          {g.tournament && (
            <span className="flex min-w-0 items-center gap-1 text-[0.75rem] font-medium text-accent">
              <Trophy aria-hidden className="size-3 shrink-0" />
              <span className="truncate">{tournamentGameLabel(t, g.tournament)}</span>
            </span>
          )}
        </span>
      </Link>
    </li>
  )
}
