import { Link } from 'react-router'
import { MessageCircle, ThumbsUp } from 'lucide-react'
import type { Game } from '../../api/types'
import { useI18n } from '../../i18n/I18nProvider'
import { cn } from '../../lib/cn'
import { Avatar } from './Avatar'
import { PlayerName } from './PlayerName'
import { RatingDelta, ResultMark } from './ResultMark'

const statusTone: Record<Game['status'], string> = {
  PENDING: 'text-gold',
  DISPUTED: 'text-accent',
  CONFIRMED: 'text-muted',
  VOIDED: 'text-faint line-through',
}

const edge = { W: 'bg-win', D: 'bg-draw', L: 'bg-loss' }
const markTone = { W: 'text-win', D: 'text-muted', L: 'text-loss' }

/** How the game went for one of its players, or null when they didn't play in it (or it was voided). */
function outcomeFor(game: Game, username?: string): 'W' | 'D' | 'L' | null {
  if (!username || game.status === 'VOIDED') return null
  const colour = game.white.username === username ? 'WHITE' : game.black.username === username ? 'BLACK' : null
  if (!colour) return null
  if (game.result === 'DRAW') return 'D'
  return (game.result === 'WHITE_WIN') === (colour === 'WHITE') ? 'W' : 'L'
}

/**
 * A game as a scoresheet line: White · result · Black, with rating changes under each name.
 * `perspective`: a username; when they played in it, the row gets a win/draw/loss edge and a coloured result.
 */
export function GameRow({ game, perspective }: { game: Game; perspective?: string }) {
  const { t, f } = useI18n()
  const rc = game.ratingChange
  const outcome = outcomeFor(game, perspective)
  return (
    // Sized by the list it sits in, not the screen: in a narrow column on a wide screen the date and
    // status step aside so the names keep their room
    <li className="relative @container">
      {outcome && <span aria-hidden className={cn('absolute inset-y-2.5 left-0 w-[3px] rounded-r-full', edge[outcome])} />}
      <Link
        to={`/games/${game.id}`}
        className="grid grid-cols-[minmax(0,1fr)_auto_minmax(0,1fr)] items-center gap-2 px-3 py-3 transition-colors hover:bg-raised/70 @md:gap-3 @md:px-5 @2xl:grid-cols-[4.5rem_minmax(0,1fr)_auto_minmax(0,1fr)_8rem]"
      >
        <span className="hidden text-sm text-muted @2xl:block">{f.shortDate(game.playedAt)}</span>
        <Side name={game.white.realName} seed={game.white.username} delta={rc?.white} winner={game.result === 'WHITE_WIN'} align="end" colourLabel={t.common.white} light />
        <span className="flex flex-col items-center">
          <ResultMark result={game.result} className={cn('w-12 text-center text-lg', game.status === 'VOIDED' && 'text-faint line-through', outcome && markTone[outcome])} />
          {outcome && <span className="sr-only">{t.outcome.word[outcome]}</span>}
          {(game.kudosCount > 0 || game.commentCount > 0) && (
            <span className="flex items-center gap-2 text-[0.75rem] text-muted tabular-nums">
              {game.kudosCount > 0 && (
                <span className="inline-flex items-center gap-0.5" aria-label={t.social.kudosCount(game.kudosCount)}>
                  <ThumbsUp aria-hidden className="size-3" />
                  {game.kudosCount}
                </span>
              )}
              {game.commentCount > 0 && (
                <span className="inline-flex items-center gap-0.5" aria-label={t.social.commentCount(game.commentCount)}>
                  <MessageCircle aria-hidden className="size-3" />
                  {game.commentCount}
                </span>
              )}
            </span>
          )}
        </span>
        <Side name={game.black.realName} seed={game.black.username} delta={rc?.black} winner={game.result === 'BLACK_WIN'} align="start" colourLabel={t.common.black} />
        <span className={cn('hidden text-right text-[0.8125rem] @2xl:block', statusTone[game.status])}>
          {game.status === 'CONFIRMED' ? (game.tournament?.name ?? (game.mode === 'ONLINE' ? `${t.play.online} · ${game.timeControl ?? ''}` : '')) : t.gameStatus[game.status]}
        </span>
      </Link>
    </li>
  )
}

function Side({
  name,
  seed,
  delta,
  winner,
  align,
  colourLabel,
  light,
}: {
  name: string
  seed: string
  delta?: { before: number; after: number }
  winner: boolean
  align: 'start' | 'end'
  colourLabel: string
  light?: boolean
}) {
  return (
    <span className={cn('flex min-w-0 items-center gap-2.5', align === 'end' && 'flex-row-reverse text-right')}>
      <span className="hidden @lg:inline-flex">
        <Avatar name={name} seed={seed} size="sm" />
      </span>
      <span className="min-w-0">
        <span className={cn('flex items-start gap-1.5', align === 'end' && 'justify-end')}>
          <span role="img" aria-label={colourLabel} className={cn('mt-[0.45em] size-2 shrink-0 rounded-[2px] border border-faint', light ? 'bg-trim' : 'bg-roof')} />
          {/* Two lines at most; in a narrow row the nickname steps aside (it's in the tooltip) */}
          <span className={cn('min-w-0 text-sm leading-snug @md:text-[0.9375rem]', winner ? 'font-semibold text-ink' : 'text-ink/80')}>
            <span className="@xl:hidden">
              <PlayerName name={name} fit="clamp" nickname="hide" />
            </span>
            <span className="hidden @xl:block">
              <PlayerName name={name} fit="clamp" />
            </span>
          </span>
        </span>
        {delta && <RatingDelta before={delta.before} after={delta.after} className="block text-[0.8125rem]" />}
      </span>
    </span>
  )
}
