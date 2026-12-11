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
 * The top three of a ranking, standing on the stone steps of the Trafon facade: their arched-window avatars
 * on steps of three heights, the leader's window lit. Shown above the full table, which still lists everyone.
 * `rows` are the first three in the order the table has them; the step shows each row's own rank.
 */
export function Podium({ rows }: { rows: LeaderboardRow[] }) {
  const { t } = useI18n()
  if (rows.length < 3) return null
  return (
    <section
      aria-label={t.podium.label}
      className="relative isolate overflow-hidden rounded-t-[2.5rem] rounded-b-panel border border-line bg-surface shadow-panel"
    >
      {/* Evening light from the windows, and the stone ground the steps stand on */}
      <div aria-hidden className="absolute inset-0 -z-10 bg-[radial-gradient(55%_70%_at_50%_100%,var(--c-backdrop-glow),transparent_75%)]" />
      <ol className="mx-auto grid max-w-2xl grid-cols-3 items-end gap-1.5 px-3 pt-7 sm:gap-3 sm:px-8 sm:pt-9">
        {rows.slice(0, 3).map((row, i) => (
          <Place key={row.player.id} row={row} place={i + 1} />
        ))}
      </ol>
      <div aria-hidden className="h-2 bg-[var(--c-plinth)]" />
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
            <>
              <span aria-hidden className="absolute -inset-5 -z-10 rounded-full bg-[radial-gradient(closest-side,color-mix(in_oklab,var(--c-lit)_55%,transparent),transparent)]" />
              <Crown aria-hidden className="mb-1 size-6 fill-current text-gold" />
            </>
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
      {/* The step: a block of stone with the place cut into it */}
      <span
        aria-hidden
        className={cn(
          'podium-step flex w-full items-start justify-center rounded-t-[10px] bg-[var(--c-step)] pt-2 font-display text-2xl leading-none font-bold text-ink shadow-[inset_0_3px_0_color-mix(in_oklab,var(--c-step)_55%,white),inset_0_-6px_10px_-6px_rgb(0_0_0/0.25)] sm:text-3xl',
          STEP[place - 1],
        )}
        style={{ animationDelay: `${(3 - place) * 70}ms` }}
      >
        {row.rank}
      </span>
    </li>
  )
}
