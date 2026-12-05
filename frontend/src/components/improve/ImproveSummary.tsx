import type { ImproveOverview } from '../../api/types'
import { useI18n } from '../../i18n/I18nProvider'

/** How many mistakes from how many analysed games, and how many of them you have solved. */
export function ImproveSummary({ overview }: { overview: ImproveOverview }) {
  const i = useI18n().t.improve
  const total = overview.mistakes.length
  const solved = overview.mistakes.filter((m) => m.solved).length
  return (
    <div className="px-4 py-4 sm:px-5">
      <p className="font-display text-lg font-semibold">{i.summary(total, overview.analysedGames)}</p>
      <div className="mt-2 flex items-center gap-3">
        <div
          role="progressbar"
          aria-label={i.progressLabel}
          aria-valuemin={0}
          aria-valuemax={total}
          aria-valuenow={solved}
          aria-valuetext={i.progress(solved, total)}
          className="h-2 flex-1 overflow-hidden rounded-full bg-raised"
        >
          <div className="h-full rounded-full bg-win transition-[width]" style={{ width: total ? `${(solved / total) * 100}%` : '0%' }} />
        </div>
        <span className="text-[0.8125rem] whitespace-nowrap text-muted tabular-nums">{i.progress(solved, total)}</span>
      </div>
    </div>
  )
}
