import type { ReactNode } from 'react'
import { Link, useParams } from 'react-router'
import { useQuery } from '@tanstack/react-query'
import { ChevronLeft, ChevronRight } from 'lucide-react'
import { yearApi } from '../api/endpoints'
import type { GroupYear, PlayerYear } from '../api/types'
import { useAuth } from '../auth/AuthProvider'
import { useGroupSlides } from '../components/year/groupSlides'
import { usePlayerSlides } from '../components/year/playerSlides'
import { Stage, StageTabs, StoryViewer } from '../components/year/StoryViewer'
import { ErrorNotice } from '../components/ui/ErrorNotice'
import { useI18n } from '../i18n/I18nProvider'
import { cn } from '../lib/cn'
import { usePageTitle } from '../lib/usePageTitle'

const EARLIEST = 2000

/** "Årets sjakk": /year/2026 is the group's year, /year/2026/kari one player's. Shown full screen, like stories. */
export function YearPage() {
  const params = useParams()
  const { me } = useAuth()
  const { t } = useI18n()
  const y = t.year
  const thisYear = new Date().getFullYear()
  const year = Number(params.year)
  const valid = Number.isInteger(year) && year >= EARLIEST && year <= thisYear
  const username = params.username
  const mine = username?.toLowerCase() === me!.username.toLowerCase()
  const closeTo = username && !mine ? `/players/${username}` : '/'

  const player = useQuery({
    queryKey: ['year', year, 'player', username?.toLowerCase()],
    queryFn: () => yearApi.player(year, username!),
    enabled: valid && !!username,
  })
  const group = useQuery({ queryKey: ['year', year, 'group'], queryFn: () => yearApi.group(year), enabled: valid && !username })
  const q = username ? player : group
  const base = (yr: number) => (username ? `/year/${yr}/${username}` : `/year/${yr}`)
  usePageTitle(valid ? y.title(year) : null)

  const header = (light: boolean) => (
    <div className="flex items-center gap-1">
      <YearArrow to={base(year - 1)} label={y.previousYear(year - 1)} hidden={year - 1 < EARLIEST}>
        <ChevronLeft aria-hidden className="size-4.5" />
      </YearArrow>
      <StageTabs
        light={light}
        items={[
          { to: `/year/${year}/${me!.username}`, label: y.yourYear, active: mine },
          { to: `/year/${year}`, label: y.groupYear, active: !username },
        ]}
      />
      <YearArrow to={base(year + 1)} label={y.nextYear(year + 1)} hidden={year + 1 > thisYear}>
        <ChevronRight aria-hidden className="size-4.5" />
      </YearArrow>
    </div>
  )

  if (valid && q.data) {
    return username ? (
      <PlayerStory key={`${year}-${username}`} data={player.data!} mine={mine} header={header} closeTo={closeTo} />
    ) : (
      <GroupStory key={year} data={group.data!} header={header} closeTo={closeTo} />
    )
  }

  return (
    <Stage tone="night" header={header(false)} closeTo={closeTo}>
      <div className="flex w-full flex-1 items-center justify-center px-6">
        {!valid || q.isError ? (
          <div className="w-full max-w-[420px] rounded-panel bg-[#fbf6ec] p-5 text-[#23252a]">
            <ErrorNotice error={valid ? q.error : null} onRetry={valid ? () => q.refetch() : undefined} />
            <p className="mt-3 text-sm">
              <Link to={closeTo} className="font-medium underline underline-offset-4">
                {y.close}
              </Link>
            </p>
          </div>
        ) : (
          <div aria-busy className="aspect-[9/16] h-[min(70dvh,760px)] animate-pulse rounded-[28px] bg-white/8" />
        )}
      </div>
    </Stage>
  )
}

/** Previous and next year, beside the tabs on wider screens. */
function YearArrow({ to, label, hidden, children }: { to: string; label: string; hidden: boolean; children: ReactNode }) {
  return (
    <Link to={to} aria-label={label} aria-hidden={hidden || undefined} tabIndex={hidden ? -1 : undefined} className={cn('grid size-9 place-items-center rounded-full opacity-75 hover:bg-white/10 hover:opacity-100 max-sm:hidden', hidden && 'invisible')}>
      {children}
    </Link>
  )
}

type Header = (light: boolean) => ReactNode

function PlayerStory({ data, mine, header, closeTo }: { data: PlayerYear; mine: boolean; header: Header; closeTo: string }) {
  const { t } = useI18n()
  const slides = usePlayerSlides(data, mine)
  return (
    <StoryViewer
      slides={slides}
      fileStem={`trafonsjakk-${data.year}-${data.player.username}`}
      header={header}
      closeTo={closeTo}
      shareLabel={mine ? t.year.shareYear : t.year.shareGroupYear}
    />
  )
}

function GroupStory({ data, header, closeTo }: { data: GroupYear; header: Header; closeTo: string }) {
  const { t } = useI18n()
  const slides = useGroupSlides(data)
  return <StoryViewer slides={slides} fileStem={`trafonsjakk-${data.year}`} header={header} closeTo={closeTo} shareLabel={t.year.shareGroupYear} />
}
