import { useState } from 'react'
import { Eye, ShieldCheck, Swords } from 'lucide-react'
import { LiveDot } from '../components/chess/Live'
import { PageHeader } from '../components/layout/PageHeader'
import { DailyWatchCard, LiveWatchCard } from '../components/play/WatchCards'
import { useWatch, type ReceivedWatch } from '../components/play/useWatch'
import { Button, ButtonLink } from '../components/ui/Button'
import { ErrorNotice } from '../components/ui/ErrorNotice'
import { Panel } from '../components/ui/Panel'
import { Skeleton } from '../components/ui/Skeleton'
import { useI18n } from '../i18n/I18nProvider'
import { useNow } from '../lib/useNow'
import { usePageTitle } from '../lib/usePageTitle'

/** Daily games shown before "Show all": they're the small part of the page. */
const DAILY_SHOWN = 6

/**
 * Watch the online games being played: clock games first, as boards with both clocks running, then the
 * daily games, small. Positions and clocks only: no engine and no analysis while a game is on, for anyone.
 */
export function WatchPage() {
  const { t } = useI18n()
  const w = t.watch
  usePageTitle(w.title)
  const q = useWatch()
  return (
    <div className="flex flex-col gap-6">
      <PageHeader icon={<Eye />} title={w.title} description={w.description} />
      {q.isPending ? (
        <div className="grid grid-cols-[repeat(auto-fill,minmax(min(100%,17rem),1fr))] gap-4">
          {[0, 1, 2].map((i) => (
            <Skeleton key={i} className="aspect-[4/5] w-full rounded-panel" />
          ))}
        </div>
      ) : q.isError ? (
        <Panel>
          <ErrorNotice error={q.error} onRetry={() => void q.refetch()} />
        </Panel>
      ) : (
        <Games watch={q.data} />
      )}
      <p className="flex items-start gap-2 text-sm text-faint">
        <ShieldCheck aria-hidden className="mt-0.5 size-4 shrink-0" />
        {w.fairPlay}
      </p>
    </div>
  )
}

function Games({ watch }: { watch: ReceivedWatch }) {
  const { t } = useI18n()
  const w = t.watch
  if (watch.live.length === 0 && watch.daily.length === 0) {
    return (
      <Panel>
        <div className="flex flex-col items-center gap-3 px-6 py-12 text-center">
          <span aria-hidden className="flex size-12 items-center justify-center rounded-full bg-accent-soft text-accent">
            <Eye className="size-6" />
          </span>
          <h2 className="font-display text-lg font-semibold text-balance">{w.emptyTitle}</h2>
          <p className="max-w-md text-[0.9375rem] text-pretty text-muted">{w.emptyBody}</p>
          <ButtonLink to="/play" className="mt-2">
            <Swords aria-hidden className="size-4" />
            {w.challenge}
          </ButtonLink>
        </div>
      </Panel>
    )
  }
  return (
    <>
      <section aria-labelledby="watch-live" className="flex flex-col gap-3">
        <div className="flex flex-wrap items-center gap-x-3 gap-y-1">
          <h2 id="watch-live" className="font-display text-xl font-semibold">
            {w.live}
          </h2>
          {watch.live.length > 0 && <LiveDot label={t.live.liveBadge} />}
          <span className="basis-full text-sm text-muted sm:basis-auto">{w.liveHint}</span>
        </div>
        {watch.live.length === 0 ? (
          <p className="flex flex-wrap items-center gap-x-3 gap-y-2 rounded-panel border border-dashed border-line px-5 py-4 text-[0.9375rem] text-muted">
            {w.noLive}
            <ButtonLink to="/play" variant="secondary" size="sm">
              <Swords aria-hidden className="size-4" />
              {w.challenge}
            </ButtonLink>
          </p>
        ) : (
          <ul className="grid grid-cols-[repeat(auto-fill,minmax(min(100%,17rem),1fr))] gap-4">
            {watch.live.map((g) => (
              <LiveWatchCard key={g.id} game={g} receivedAt={watch.receivedAt} />
            ))}
          </ul>
        )}
      </section>

      {watch.daily.length > 0 && <Daily games={watch.daily} />}
    </>
  )
}

function Daily({ games }: { games: ReceivedWatch['daily'] }) {
  const w = useI18n().t.watch
  const [all, setAll] = useState(false)
  const now = useNow(true, 60_000)
  const shown = all ? games : games.slice(0, DAILY_SHOWN)
  return (
    <Panel title={w.daily} action={<span className="text-[0.8125rem] text-muted">{w.dailyHint}</span>}>
      <ul aria-label={w.daily} className="grid gap-x-2 px-3 pt-1 pb-3 sm:grid-cols-2 lg:grid-cols-3">
        {shown.map((g) => (
          <DailyWatchCard key={g.id} game={g} now={now} />
        ))}
      </ul>
      {games.length > DAILY_SHOWN && (
        <div className="border-t border-line px-5 py-2.5">
          <Button variant="ghost" size="sm" aria-expanded={all} onClick={() => setAll(!all)}>
            {all ? w.showFewer : w.showAll(games.length)}
          </Button>
        </div>
      )}
    </Panel>
  )
}
