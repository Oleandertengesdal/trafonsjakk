import { Link } from 'react-router'
import { useQuery } from '@tanstack/react-query'
import { CalendarClock, Crown, Globe, Plus, Trophy } from 'lucide-react'
import { tournamentsApi } from '../api/endpoints'
import type { TournamentSummary } from '../api/types'
import { PageHeader } from '../components/layout/PageHeader'
import { ButtonLink } from '../components/ui/Button'
import { EmptyState } from '../components/ui/EmptyState'
import { Panel } from '../components/ui/Panel'
import { SkeletonRows } from '../components/ui/Skeleton'
import { useI18n } from '../i18n/I18nProvider'
import { cn } from '../lib/cn'
import { plainName } from '../lib/names'
import { usePageTitle } from '../lib/usePageTitle'
import { queryFallback } from '../components/feedback/PageState'
import { clockLabel } from '../i18n/rounds'

export function TournamentsPage() {
  const { t } = useI18n()
  usePageTitle(t.tournaments.title)
  const q = useQuery({ queryKey: ['tournaments'], queryFn: tournamentsApi.list })
  const newButton = (
    <ButtonLink to="/tournaments/new" className="gap-2">
      <Plus aria-hidden className="size-4.5" /> {t.tournaments.new}
    </ButtonLink>
  )
  const live = q.data?.filter((x) => x.status === 'IN_PROGRESS' || x.status === 'REGISTRATION') ?? []
  const past = q.data?.filter((x) => x.status === 'COMPLETED' || x.status === 'CANCELLED') ?? []

  return (
    <>
      <PageHeader icon={<Trophy />} title={t.tournaments.title} description={t.tournaments.description} action={newButton} />
      {queryFallback(q, {
        skeleton: (
          <Panel>
            <SkeletonRows rows={4} />
          </Panel>
        ),
        isEmpty: (list) => list.length === 0,
        empty: (
          <Panel>
            <EmptyState icon={<Trophy />} title={t.tournaments.emptyTitle} action={newButton}>
              {t.tournaments.emptyBody}
            </EmptyState>
          </Panel>
        ),
      }) ?? (
        <div className="flex flex-col gap-8">
          {live.length > 0 && <Section title={t.tournaments.running} items={live} />}
          {past.length > 0 && <Section title={t.tournaments.finished} items={past} />}
        </div>
      )}
    </>
  )
}

function Section({ title, items }: { title: string; items: TournamentSummary[] }) {
  const { t, f } = useI18n()
  return (
    <section>
      <h2 className="mb-3 flex items-center gap-2 font-display text-lg font-semibold">
        {title}
        <span className="rounded-full bg-raised px-2 text-[0.8125rem] leading-6 font-medium text-muted tabular-nums">{items.length}</span>
      </h2>
      <ul className="grid grid-cols-1 gap-3 md:grid-cols-2">
        {items.map((x) => (
          <li key={x.id} className="flex">
            <Link
              to={`/tournaments/${x.id}`}
              className="group lift flex w-full flex-col gap-4 rounded-panel border border-line bg-surface p-4 shadow-panel hover:border-faint/60 sm:p-5"
            >
              <span className="flex items-start gap-3.5">
                <span
                  className={cn(
                    'flex h-11 w-10 shrink-0 items-end justify-center rounded-t-full rounded-b-[5px] pb-2.5',
                    x.status === 'COMPLETED' ? 'bg-brand text-on-accent' : 'bg-raised text-muted ring-1 ring-line ring-inset',
                  )}
                >
                  {x.status === 'COMPLETED' ? <Crown aria-hidden className="size-5" /> : <Trophy aria-hidden className="size-5" />}
                </span>
                <span className="min-w-0 flex-1">
                  <span className="block font-display text-[1.0625rem] leading-snug font-semibold [overflow-wrap:anywhere] group-hover:text-accent">{x.name}</span>
                  <span className="mt-0.5 block text-[0.8125rem] text-muted [overflow-wrap:anywhere]">
                    {t.tournaments.meta(
                      x.doubleRoundRobin ? `${t.format[x.format]} (${t.format.double})` : t.format[x.format],
                      t.common.players(x.participantCount),
                      plainName(x.createdBy.realName),
                    )}
                  </span>
                  {x.mode === 'ONLINE' && x.timeControl && <OnlineBadge tournament={x} />}
                </span>
              </span>
              <span className="mt-auto flex flex-wrap items-center justify-between gap-x-3 gap-y-1.5 border-t border-line pt-3 text-[0.8125rem]">
                <StatusPill tournament={x} />
                <span className="text-faint">{f.date(x.completedAt ?? x.startedAt ?? x.createdAt)}</span>
              </span>
            </Link>
          </li>
        ))}
      </ul>
    </section>
  )
}

/** "Nett · 10+5": played online, and with which clock; before the start, when it starts if that's agreed. */
function OnlineBadge({ tournament: x }: { tournament: TournamentSummary }) {
  const { t, f } = useI18n()
  return (
    <span className="mt-2 flex flex-wrap items-center gap-x-2.5 gap-y-1 text-[0.8125rem]">
      <span className="inline-flex items-center gap-1 rounded-full bg-accent-soft px-2.5 py-0.5 font-medium text-accent">
        <Globe aria-hidden className="size-3.5" />
        {t.tournaments.onlineBadge(clockLabel(t, x.timeControl!))}
      </span>
      {x.status === 'REGISTRATION' && x.startsAt && (
        <span className="inline-flex items-center gap-1 text-muted">
          <CalendarClock aria-hidden className="size-3.5" />
          {t.tournaments.startsAt(f.dateTime(x.startsAt))}
        </span>
      )}
    </span>
  )
}

/** Where a tournament stands, as a small coloured label; a finished one names its winner. */
function StatusPill({ tournament: x }: { tournament: TournamentSummary }) {
  const { t } = useI18n()
  if (x.winner)
    return (
      <span className="inline-flex min-w-0 items-center gap-1.5 font-medium text-ink">
        <Crown aria-hidden className="size-3.5 shrink-0 text-gold" />
        <span className="min-w-0 [overflow-wrap:anywhere]">{t.tournaments.wonBy(plainName(x.winner.realName))}</span>
      </span>
    )
  const tone =
    x.status === 'IN_PROGRESS' ? 'bg-win/12 text-win' : x.status === 'REGISTRATION' ? 'bg-gold/12 text-gold' : 'bg-raised text-muted'
  return (
    <span className={cn('inline-flex items-center gap-1.5 rounded-full px-2.5 py-0.5 font-medium', tone)}>
      {x.status === 'IN_PROGRESS' && <span aria-hidden className="size-1.5 rounded-full bg-current" />}
      {t.tournamentStatus[x.status]}
    </span>
  )
}
