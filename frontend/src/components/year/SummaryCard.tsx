import type { PlayerRef } from '../../api/types'
import { cn } from '../../lib/cn'
import { Piece, type PieceKind } from './art'
import { A, ArchMark, CardAvatar } from './Poster'
import type { PersonalityId } from './wrapped'

const BADGE_PIECE: Record<PersonalityId, PieceKind> = {
  giantSlayer: 'pawn',
  comebackKid: 'king',
  attacker: 'knight',
  wall: 'rook',
  marathoner: 'bishop',
  onlineWarrior: 'pawn',
  dominator: 'queen',
  regular: 'rook',
  allRounder: 'knight',
}

/**
 * The last card, made to be screenshotted and shared: who, which year, the personality and up to six numbers,
 * under the arched Trafon window. With `player` it's a player's year; without, the group's.
 */
export function SummaryCard({
  kicker,
  footer,
  player,
  title,
  year,
  badge,
  stats,
}: {
  kicker: string
  footer: string
  player?: PlayerRef
  title: string
  year: number
  badge: { id: PersonalityId; name: string } | null
  stats: [string, string][]
}) {
  return (
    <article data-tone="night" className="wr-poster flex h-full w-full flex-col">
      {/* The year, huge, behind everything */}
      <A
        aria-hidden
        anim="fade"
        duration={1400}
        className="wr-display pointer-events-none absolute -right-[6cqw] -bottom-[8cqw] -z-10 text-[58cqw] text-[var(--wr-hi)] opacity-[0.13]"
      >
        {year}
      </A>
      <div className="relative flex min-h-0 flex-1 flex-col px-[7cqw] pt-[24cqw] pb-[5cqw]">
        <p className="wr-kicker wr-a opacity-95">{kicker}</p>
        <div className="mt-[4cqw] flex items-center gap-[4cqw]">
          {player ? (
            <A anim="pop" delay={150}>
              <CardAvatar player={player} size="lg" />
            </A>
          ) : (
            <A anim="pop" delay={150} className="text-[var(--wr-hi)]">
              <ArchMark className="size-[16cqw]" />
            </A>
          )}
          <div className="min-w-0">
            <A as="h2" delay={250} className="wr-lede text-[8cqw] leading-[1.02] break-words">
              {title}
            </A>
            <A as="p" delay={350} className="wr-display mt-[1cqw] text-[11cqw] text-[var(--wr-hi)]">
              {year}
            </A>
          </div>
        </div>
        {badge && (
          <A anim="pop" delay={600} className="mt-[5cqw] self-start">
            <p className="wr-stamp inline-flex items-center gap-[2cqw] rounded-full bg-[var(--wr-hi)] py-[1.6cqw] pr-[4cqw] pl-[2cqw] font-display text-[max(15px,5cqw)] font-bold text-[#23252a]">
              <span className="grid size-[8cqw] place-items-center rounded-full bg-[var(--wr-on-hi)] text-[var(--wr-hi)]">
                <Piece kind={BADGE_PIECE[badge.id]} className="w-[5.5cqw]" />
              </span>
              {badge.name}
            </p>
          </A>
        )}
        <dl className="mt-[6cqw] grid grid-cols-2 gap-x-[5cqw]">
          {stats.map(([label, value], i) => (
            <A key={label} delay={700 + i * 90} className="border-t border-current/25 py-[2.4cqw]">
              <dt className="text-[max(12px,3.5cqw)] opacity-90">{label}</dt>
              <dd className={cn('wr-display mt-[0.5cqw] truncate', value.length > 9 ? 'text-[7cqw]' : value.length > 6 ? 'text-[9cqw]' : 'text-[11cqw]')}>{value}</dd>
            </A>
          ))}
        </dl>
        <div className="flex-1" />
        <p className="mt-[3cqw] flex items-center gap-[1.6cqw] text-[max(11px,3.2cqw)] font-medium opacity-90">
          <ArchMark />
          {footer}
        </p>
      </div>
    </article>
  )
}
