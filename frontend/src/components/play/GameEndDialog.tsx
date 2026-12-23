// The end of a game you played: who won and how, your rating counting to its new value, and what you may want
// next. It opens over the board with the last position still on it; closing it leads to the review.
import { useEffect, useState } from 'react'
import { Handshake, RotateCcw, Search, Trophy, Flag } from 'lucide-react'
import type { Colour, OnlineGame } from '../../api/types'
import { useI18n } from '../../i18n/I18nProvider'
import { cn } from '../../lib/cn'
import { useAnimatedNumber } from '../../lib/motion'
import { plainName } from '../../lib/names'
import { RatingDelta } from '../chess/ResultMark'
import { Button, ButtonLink } from '../ui/Button'
import { Dialog } from '../ui/Dialog'

export function GameEndDialog({
  game: g,
  mine,
  open,
  busy,
  onRematch,
  onReview,
}: {
  game: OnlineGame
  mine: Colour
  open: boolean
  busy: boolean
  onRematch: () => void
  onReview: () => void
}) {
  const p = useI18n().t.play
  const won = g.result === (mine === 'WHITE' ? 'WHITE_WIN' : 'BLACK_WIN')
  const drawn = g.result === 'DRAW'
  const opponent = plainName((mine === 'WHITE' ? g.black : g.white).realName)
  const change = g.ratingChange && (mine === 'WHITE' ? g.ratingChange.white : g.ratingChange.black)
  const Icon = won ? Trophy : drawn ? Handshake : Flag
  return (
    <Dialog open={open} onClose={onReview} title={won ? p.youWon : drawn ? p.youDrew : p.youLost}>
      {open && (
        <div data-testid="game-end" className="flex flex-col gap-5">
          <div className="flex items-center gap-4">
            <span
              aria-hidden
              className={cn(
                'flex h-16 w-14 shrink-0 animate-pop items-center justify-center rounded-t-full rounded-b-[8px]',
                won ? 'bg-win text-on-accent' : drawn ? 'bg-raised text-ink' : 'bg-accent-soft text-accent',
              )}
            >
              <Icon className="size-7" />
            </span>
            <p className="min-w-0 text-[0.9375rem] text-muted [overflow-wrap:anywhere]">
              {p.againstName(opponent)}
              {g.endReason && <>, {p.endReasons[g.endReason]}</>}
            </p>
          </div>
          {change && <NewRating before={change.before} after={change.after} />}
          <div className="flex flex-col gap-2 sm:flex-row">
            <Button className="sm:flex-1" onClick={onReview}>
              <Search aria-hidden className="size-4" />
              {p.seeReview}
            </Button>
            {g.tournament ? (
              <ButtonLink to={`/tournaments/${g.tournament.id}`} variant="secondary" className="sm:flex-1">
                <Trophy aria-hidden className="size-4" />
                {p.backToTournament}
              </ButtonLink>
            ) : (
              <Button variant="secondary" className="sm:flex-1" loading={busy} onClick={onRematch}>
                <RotateCcw aria-hidden className="size-4" />
                {p.rematch}
              </Button>
            )}
          </div>
        </div>
      )}
    </Dialog>
  )
}

/** Your new rating, counting from the old one once the dialog is there. */
function NewRating({ before, after }: { before: number; after: number }) {
  const p = useI18n().t.play
  const [target, setTarget] = useState(before)
  useEffect(() => {
    const timer = window.setTimeout(() => setTarget(after), 250)
    return () => window.clearTimeout(timer)
  }, [after])
  const shown = useAnimatedNumber(target, 800)
  return (
    <div className="flex items-baseline justify-between gap-3 rounded-control border border-line bg-raised/50 px-4 py-3">
      <span className="text-[0.9375rem] text-muted">{p.newRating}</span>
      <span className="flex items-baseline gap-2">
        <span className="sr-only">{after}</span>
        <span aria-hidden className="font-display text-2xl font-bold tabular-nums">{shown}</span>
        <RatingDelta before={before} after={after} />
      </span>
    </div>
  )
}
