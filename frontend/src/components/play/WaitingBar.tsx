// The bar at the top of every page when something online waits for you: your move (a running clock in
// red, pulsing) or a challenge to answer. One tap to the board, or to Play when there's more than one.
import { Link } from 'react-router'
import { ChevronRight, Swords } from 'lucide-react'
import { useI18n } from '../../i18n/I18nProvider'
import { cn } from '../../lib/cn'
import { plainName } from '../../lib/names'
import type { Waiting } from './waiting'

export function WaitingBar({ waiting: w }: { waiting: Waiting | null }) {
  const { t, f } = useI18n()
  const p = t.play
  if (!w) return null

  const text =
    w.opponent !== null
      ? p.yourMoveAgainst(plainName(w.opponent))
      : w.challenger !== null
        ? p.challengedYou(plainName(w.challenger))
        : p.waitingSummary(w.games, w.challenges)
  const phrase = w.clockRunning ? p.clockRunning : w.deadline ? p.moveBy(f.relative(w.deadline)) : null
  const when = phrase && phrase.charAt(0).toLocaleUpperCase() + phrase.slice(1)
  const action = w.opponent !== null ? p.playMove : w.challenger !== null ? p.answerChallenge : p.seeAll

  return (
    <div
      role="status"
      data-urgent={w.urgent || undefined}
      className={cn(
        'flex items-center gap-3 rounded-control px-4 py-2.5 shadow-sm',
        w.urgent ? 'bg-brand text-on-accent' : 'border border-brand/40 bg-accent-soft text-ink',
      )}
    >
      <span aria-hidden className="relative flex size-2.5 shrink-0">
        {w.urgent && <span className="absolute inline-flex size-full rounded-full bg-on-accent/70 motion-safe:animate-ping" />}
        <span className={cn('relative inline-flex size-2.5 rounded-full', w.urgent ? 'bg-on-accent' : 'bg-brand')} />
      </span>
      <Swords aria-hidden className="hidden size-4.5 shrink-0 sm:block" />
      <span className="min-w-0 flex-1 text-[0.9375rem] leading-snug">
        <span className="line-clamp-2 font-semibold [overflow-wrap:anywhere] sm:inline" title={text}>{text}</span>
        {when && <span className={cn('block text-[0.8125rem] sm:ml-2 sm:inline', w.urgent ? 'text-on-accent/85' : 'text-muted')}>{when}</span>}
      </span>
      <Link
        to={w.to}
        className={cn(
          'flex shrink-0 items-center gap-0.5 rounded-full px-3.5 py-1.5 text-[0.875rem] font-semibold transition-transform active:translate-y-px',
          w.urgent ? 'bg-on-accent text-brand' : 'bg-ink text-page',
        )}
      >
        {action}
        <ChevronRight aria-hidden className="size-4" />
      </Link>
    </div>
  )
}
