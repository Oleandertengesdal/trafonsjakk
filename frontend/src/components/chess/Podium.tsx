import { Link } from 'react-router'
import { Crown } from 'lucide-react'
import type { LeaderboardRow } from '../../api/types'
import { useI18n } from '../../i18n/I18nProvider'
import { cn } from '../../lib/cn'
import { Avatar } from './Avatar'
import { Rating } from './PlayerLink'
import { PlayerName } from './PlayerName'

// Read first to third; shown second, first, third from the left, like steps up to a door
const STEP = ['h-20 sm:h-28', 'h-14 sm:h-20', 'h-10 sm:h-14']

/**
 * The top three of a ranking, on steps of three heights. Shown above the full table, which still lists everyone.
 * `rows` are the first three in the order the table has them; the step shows each row's own rank.
 */
export function Podium({ rows }: { rows: LeaderboardRow[] }) {
  const { t } = useI18n()
  if (rows.length < 3) return null
  return (
    <section
      aria-label={t.podium.label}
      className="overflow-hidden rounded-panel border border-line bg-surface shadow-panel"
    >
      <ol className="mx-auto grid max-w-2xl grid-cols-3 items-end gap-1.5 px-3 pt-7 sm:gap-3 sm:px-8 sm:pt-9">
        {rows.slice(0, 3).map((row, i) => (
          <Place key={row.player.id} row={row} place={i + 1} />
        ))}
      </ol>
    </section>
  )
}

function Place({ row, place }: { row: LeaderboardRow; place: number }) {
  const { t } = useI18n()
  const first = place === 1
  return (
    <li className={cn('flex min-w-0 flex-col items-center text-center', first ? 'order-2' : place === 2 ? 'order-1' : 'order-3')}>
      <Link
        to={`/players/${row.player.username}`}
        aria-label={`${t.podium.place(place)}: ${row.player.realName}`}
        className="group tap flex w-full min-w-0 flex-col items-center gap-2 rounded-panel px-1 pb-3 [--press-scale:var(--press-scale-card)]"
      >
        <span className="relative flex flex-col items-center">
          {first && (
            <Crown aria-hidden className="mb-1.5 size-5 fill-current text-gold" />
          )}
          <Avatar
            name={row.player.realName}
            seed={row.player.username}
            size={first ? 'xl' : 'lg'}
            className="transition-transform duration-(--dur-base) ease-standard group-hover:-translate-y-0.5"
          />
        </span>
        <PlayerName
          name={row.player.realName}
          fit="clamp"
          nickname="below"
          className={cn('w-full font-display leading-tight transition-colors duration-(--dur-quick) group-hover:text-accent', first ? 'text-[0.9375rem] font-bold sm:text-lg' : 'text-sm font-semibold sm:text-base')}
        />
        <Rating value={row.player.rating} provisional={row.player.provisional} className={cn('font-display font-bold tracking-tight', first ? 'text-2xl sm:text-3xl' : 'text-xl sm:text-2xl')} />
      </Link>
      {/* The step, with the place on it */}
      <span
        aria-hidden
        className={cn(
          'podium-step flex w-full items-start justify-center rounded-t-control pt-2.5 font-display text-2xl leading-none font-extrabold sm:text-3xl',
          first ? 'bg-brand text-on-accent' : 'bg-accent-soft text-accent',
          STEP[place - 1],
        )}
        style={{ animationDelay: `${(3 - place) * 70}ms` }}
      >
        {row.rank}
      </span>
    </li>
  )
}
