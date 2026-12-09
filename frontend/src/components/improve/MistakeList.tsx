import { CheckCircle2 } from 'lucide-react'
import type { Mistake } from '../../api/types'
import { useI18n } from '../../i18n/I18nProvider'
import { Button } from '../ui/Button'
import { moveNumber } from './judge'
import { JudgementBadge, MistakeContext } from './MistakeMeta'
import { plainName } from '../../lib/names'

/** The exercises, one row each: what kind of mistake, from which game, solved or not, and a way in. */
export function MistakeList({ mistakes, onTrain }: { mistakes: Mistake[]; onTrain: (m: Mistake) => void }) {
  const i = useI18n().t.improve
  return (
    <ul aria-label={i.list} className="divide-y divide-line">
      {mistakes.map((m) => (
        <li key={`${m.gameId}-${m.ply}`} className="flex items-center gap-3 px-4 py-3 sm:px-5">
          <div className="min-w-0 flex-1">
            <p className="flex flex-wrap items-center gap-2">
              <JudgementBadge judgement={m.judgement} />
              <span className="min-w-0 truncate font-medium" title={m.opponent.realName}>
                {i.against(plainName(m.opponent.realName))}
              </span>
              {m.solved && (
                <span className="inline-flex items-center gap-1 text-[0.8125rem] text-win">
                  <CheckCircle2 aria-hidden className="size-4" />
                  {i.solved}
                </span>
              )}
            </p>
            <MistakeContext mistake={m} className="mt-0.5" />
          </div>
          <Button
            variant={m.solved ? 'secondary' : 'primary'}
            size="sm"
            aria-label={i.trainLabel(String(moveNumber(m.ply)), m.opponent.realName)}
            onClick={() => onTrain(m)}
          >
            {i.train}
          </Button>
        </li>
      ))}
    </ul>
  )
}
