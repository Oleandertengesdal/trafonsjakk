import { Link } from 'react-router'
import type { PlayerRef } from '../../api/types'
import { useI18n } from '../../i18n/I18nProvider'
import { cn } from '../../lib/cn'
import { useAnimatedNumber } from '../../lib/motion'
import { Avatar } from './Avatar'
import { PlayerName, type NameFit, type NicknameMode } from './PlayerName'

/** A rating. When it changes while on screen (after a game), it counts to the new number (--dur-slow). */
export function Rating({ value, provisional, className }: { value: number; provisional: boolean; className?: string }) {
  const { t } = useI18n()
  const shown = useAnimatedNumber(value)
  return (
    <span className={cn('tabular-nums', className)} title={provisional ? t.rating.provisionalHint : undefined}>
      {shown}
      {provisional && <span className="text-faint">?</span>}
    </span>
  )
}

export function PlayerLink({
  player,
  showAvatar = true,
  showRating = false,
  fit = 'wrap',
  nickname = 'inline',
  className,
}: {
  player: PlayerRef
  showAvatar?: boolean
  showRating?: boolean
  fit?: NameFit
  nickname?: NicknameMode
  className?: string
}) {
  return (
    <Link to={`/players/${player.username}`} className={cn('group inline-flex min-w-0 items-center gap-2.5 rounded-md', className)}>
      {showAvatar && <Avatar name={player.realName} seed={player.username} size="sm" />}
      <PlayerName name={player.realName} fit={fit} nickname={nickname} className="flex-1 font-medium transition-colors duration-(--dur-quick) group-hover:text-accent" />
      {showRating && <Rating value={player.rating} provisional={player.provisional} className="shrink-0 text-sm text-muted" />}
    </Link>
  )
}
