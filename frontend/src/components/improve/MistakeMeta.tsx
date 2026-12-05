import { Link } from 'react-router'
import type { Mistake } from '../../api/types'
import { useI18n } from '../../i18n/I18nProvider'
import { cn } from '../../lib/cn'
import { moveNumber } from './judge'

/** MISTAKE / BLUNDER, as a small coloured label. */
export function JudgementBadge({ judgement }: { judgement: Mistake['judgement'] }) {
  const a = useI18n().t.analysis
  const blunder = judgement === 'BLUNDER'
  return (
    <span
      className={cn(
        'inline-flex shrink-0 items-center rounded-full px-2 py-0.5 text-[0.75rem] font-semibold tracking-wide uppercase',
        blunder ? 'bg-loss/12 text-loss' : 'bg-gold/15 text-gold',
      )}
    >
      {blunder ? a.judgement.blunder : a.judgement.mistake}
      <span aria-hidden className="ml-1">
        {blunder ? '??' : '?'}
      </span>
    </span>
  )
}

/** Where the mistake comes from: the opponent, when, your colour, the move, and a link to the game. */
export function MistakeContext({ mistake, link = true, className }: { mistake: Mistake; link?: boolean; className?: string }) {
  const { t, f } = useI18n()
  const i = t.improve
  const colour = mistake.colour === 'WHITE' ? t.common.white : t.common.black
  return (
    <p className={cn('flex flex-wrap items-center gap-x-1.5 gap-y-0.5 text-[0.8125rem] text-muted', className)}>
      <time dateTime={mistake.playedAt}>{f.date(mistake.playedAt)}</time>
      <span aria-hidden>·</span>
      <span>{i.youHad(colour)}</span>
      <span aria-hidden>·</span>
      <span>{i.moveNumber(moveNumber(mistake.ply))}</span>
      {link && (
        <>
          <span aria-hidden>·</span>
          <Link to={`/games/${mistake.gameId}`} className="font-medium text-accent underline-offset-4 hover:underline">
            {i.seeGame}
          </Link>
        </>
      )}
    </p>
  )
}
