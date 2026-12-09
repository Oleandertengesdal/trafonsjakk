import { Cpu } from 'lucide-react'
import type { ImproveOverview } from '../../api/types'
import { useI18n } from '../../i18n/I18nProvider'
import { Button } from '../ui/Button'
import type { AnalyseRun } from './useAnalyseGames'
import { plainName } from '../../lib/names'

type Unanalysed = ImproveOverview['unanalysed'][number]

/**
 * Your games without an engine analysis: analyse them here, one after another, with progress and a stop
 * button. `batch` is the list the run started with (the overview shrinks as games get analysed).
 */
export function AnalysePanel({
  unanalysed,
  batch,
  run,
  onStart,
  onStop,
}: {
  unanalysed: Unanalysed[]
  batch: Unanalysed[]
  run: AnalyseRun
  onStart: () => void
  onStop: () => void
}) {
  const { t } = useI18n()
  const i = t.improve
  const running = run.status === 'running'
  const current = running ? batch[run.index] : undefined
  return (
    <section aria-labelledby="improve-analyse" className="flex flex-col gap-3 px-4 py-4 sm:px-5">
      <div className="flex items-start gap-3">
        <Cpu aria-hidden className="mt-0.5 size-5 shrink-0 text-faint" />
        <div className="min-w-0">
          <h2 id="improve-analyse" className="font-medium">
            {running ? i.unanalysedTitle(batch.length) : unanalysed.length > 0 ? i.unanalysedTitle(unanalysed.length) : t.analysis.title}
          </h2>
          {!running && unanalysed.length > 0 && <p className="mt-0.5 text-[0.875rem] text-muted">{i.unanalysedBody}</p>}
        </div>
      </div>

      <div aria-live="polite" className="flex flex-col gap-2 empty:hidden">
        {running && (
          <>
            <p className="text-[0.875rem] [overflow-wrap:anywhere]">
              {i.analysing(run.index + 1, run.total)}
              {current && <span className="text-muted"> · {i.against(plainName(current.opponent.realName))}</span>}
            </p>
            {run.positions && (
              <div
                role="progressbar"
                aria-label={i.analysing(run.index + 1, run.total)}
                aria-valuemin={0}
                aria-valuemax={run.positions.total}
                aria-valuenow={run.positions.done}
                aria-valuetext={i.positions(run.positions.done, run.positions.total)}
                className="h-1.5 overflow-hidden rounded-full bg-raised"
              >
                <div className="h-full bg-brand transition-[width]" style={{ width: `${(run.positions.done / run.positions.total) * 100}%` }} />
              </div>
            )}
          </>
        )}
        {(run.status === 'done' || run.status === 'stopped') && (
          <p className="text-[0.875rem]">
            {run.status === 'done' ? i.analysed(run.analysed) : i.stopped(run.analysed)}
            {run.failed > 0 && <span className="text-muted"> {i.failed(run.failed)}</span>}
            {run.withheld > 0 && <span className="text-muted"> {i.withheld(run.withheld)}</span>}
          </p>
        )}
        {run.status === 'error' && <p className="text-[0.875rem] text-accent">{t.analysis.failed}</p>}
      </div>

      <div>
        {running ? (
          <Button variant="secondary" size="sm" onClick={onStop} loading={run.stopping}>
            {run.stopping ? i.stopping : i.stop}
          </Button>
        ) : (
          unanalysed.length > 0 && (
            <Button size="sm" onClick={onStart}>
              {i.analyse(unanalysed.length)}
            </Button>
          )
        )}
      </div>
    </section>
  )
}
