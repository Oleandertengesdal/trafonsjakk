import { Check, X } from 'lucide-react'
import { useI18n } from '../../i18n/I18nProvider'
import { cn } from '../../lib/cn'

/** One puzzle of a run: solved or missed. */
export interface RushTry {
  id: string
  solved: boolean
}

/** Why a run ended. */
export type RushEnd = 'time' | 'strikes' | 'stopped' | 'all'

/** The puzzles of a run so far, in order: a green tick or a red cross each. */
export function RushStrip({ tries }: { tries: RushTry[] }) {
  const p = useI18n().t.puzzles
  return (
    <div className="flex flex-col gap-2">
      <h3 className="text-sm font-medium text-muted">{p.runResults}</h3>
      <ol aria-label={p.runResults} className="flex min-h-7 flex-wrap gap-1">
        {tries.map((x, i) => (
          <li
            key={i}
            className={cn('rise grid size-7 place-items-center rounded-[6px] text-[#fff9f2]', x.solved ? 'bg-[#2b7651]' : 'bg-[#a8493f]')}
          >
            {x.solved ? <Check aria-hidden className="size-4" /> : <X aria-hidden className="size-4" />}
            <span className="sr-only">{x.solved ? p.rushSolved : p.rushMissed}</span>
          </li>
        ))}
      </ol>
    </div>
  )
}
