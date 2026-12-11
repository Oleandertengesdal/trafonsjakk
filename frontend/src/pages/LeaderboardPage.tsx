import { Fragment, useEffect } from 'react'
import { Link, useLocation, useSearchParams } from 'react-router'
import { useQuery } from '@tanstack/react-query'
import { TrendingUp, Trophy } from 'lucide-react'
import { awardsApi, leaderboardApi } from '../api/endpoints'
import { AwardsPanel } from '../components/awards/AwardsPanel'
import { Avatar } from '../components/chess/Avatar'
import { PlayerName } from '../components/chess/PlayerName'
import { Podium } from '../components/chess/Podium'
import { Rating } from '../components/chess/PlayerLink'
import { PageHeader } from '../components/layout/PageHeader'
import { EmptyState } from '../components/ui/EmptyState'
import { ErrorNotice } from '../components/ui/ErrorNotice'
import { Panel } from '../components/ui/Panel'
import { Segmented } from '../components/ui/Segmented'
import type { GameMode } from '../api/types'
import { SkeletonRows } from '../components/ui/Skeleton'
import { signed } from '../i18n/format'
import { useI18n } from '../i18n/I18nProvider'
import { cn } from '../lib/cn'
import { RANKED_MIN_GAMES } from '../lib/ranking'
import { usePageTitle } from '../lib/usePageTitle'

export function LeaderboardPage() {
  const { t, f } = useI18n()
  const lb = t.leaderboard
  usePageTitle(lb.title)
  const [params, setParams] = useSearchParams()
  const pool: GameMode = params.get('pool') === 'online' ? 'ONLINE' : 'OTB'
  const online = pool === 'ONLINE'
  const q = useQuery({ queryKey: online ? ['leaderboard', 'ONLINE'] : ['leaderboard'], queryFn: () => leaderboardApi.get(pool) })
  const awards = useQuery({ queryKey: ['awards', 'list', null], queryFn: () => awardsApi.list() })
  const reigning = awards.data?.find((w) => w.kind === 'PLAYER_OF_MONTH')
  const { hash } = useLocation()

  // "See the standings" on the home page links to #awards
  useEffect(() => {
    if (hash === '#awards') document.getElementById('awards')?.scrollIntoView()
  }, [hash])

  return (
    <>
      <PageHeader icon={<TrendingUp />} title={lb.title} description={online ? lb.onlineDescription(RANKED_MIN_GAMES) : lb.description(RANKED_MIN_GAMES)} />
      <div className="mb-4 max-w-sm">
        <Segmented
          label={lb.pool}
          hideLabel
          value={pool}
          onChange={(v) => setParams(v === 'ONLINE' ? { pool: 'online' } : {}, { replace: true })}
          options={[
            { value: 'OTB', label: lb.pools.OTB },
            { value: 'ONLINE', label: lb.pools.ONLINE },
          ]}
        />
      </div>
      {/* The top three on the steps; the table below still has everyone */}
      {q.data && (
        <div className="mb-4">
          <Podium rows={q.data.filter((r) => r.rank !== null).slice(0, 3)} />
        </div>
      )}
      <Panel>
        {q.isPending ? (
          <SkeletonRows rows={8} />
        ) : q.isError ? (
          <ErrorNotice error={q.error} onRetry={() => q.refetch()} />
        ) : q.data.length === 0 ? (
          <EmptyState icon={<TrendingUp />} title={online ? lb.onlineEmpty : lb.empty} />
        ) : (
          <table className="w-full text-[0.9375rem]">
            <caption className="sr-only">{lb.caption}</caption>
            <thead>
              <tr className="text-left text-[0.8125rem] text-muted">
                <th scope="col" className="w-10 px-3 py-3 font-medium sm:w-12 sm:px-5">#</th>
                <th scope="col" className="py-3 font-medium">{lb.player}</th>
                <th scope="col" className="px-3 py-3 text-right font-medium">{lb.rating}</th>
                <th scope="col" className="hidden px-3 py-3 text-right font-medium whitespace-nowrap sm:table-cell" title={lb.last5Title}>{lb.last5}</th>
                <th scope="col" className="hidden px-3 py-3 text-right font-medium whitespace-nowrap md:table-cell">{lb.wdl}</th>
                <th scope="col" className="hidden px-3 py-3 text-right font-medium md:table-cell">{lb.score}</th>
                <th scope="col" className="hidden px-5 py-3 text-right font-medium whitespace-nowrap lg:table-cell">{lb.lastGame}</th>
              </tr>
            </thead>
            <tbody>
              {q.data.map((r, i) => {
                const firstUnranked = r.rank === null && (i === 0 || q.data[i - 1].rank !== null)
                const score = r.games ? (r.wins + r.draws / 2) / r.games : 0
                return (
                  <Fragment key={r.player.id}>
                  {firstUnranked && (
                    <tr className="border-t-2 border-t-faint/40">
                      <th scope="colgroup" colSpan={7} className="bg-raised/60 px-3 py-2 text-left text-[0.8125rem] font-medium text-muted sm:px-5">
                        {lb.unranked(RANKED_MIN_GAMES)}
                      </th>
                    </tr>
                  )}
                  <tr className="row border-t border-line">
                    <td className={cn('px-3 py-3 font-display font-semibold tabular-nums sm:px-5', r.rank === 1 ? 'text-accent' : 'text-faint')}>{r.rank ?? ''}</td>
                    <td className="w-full max-w-0 py-3">
                      <Link to={`/players/${r.player.username}`} className="flex min-w-[8rem] items-center gap-3 hover:text-accent">
                        <Avatar name={r.player.realName} seed={r.player.username} size="sm" />
                        <span className="min-w-0 flex-1">
                          <span className="flex items-start gap-1.5 font-medium">
                            <PlayerName name={r.player.realName} fit="clamp" nickname="below" />
                            {!online && reigning?.player.id === r.player.id && (
                              <Trophy role="img" aria-label={t.awards.reigning(f.monthYear(reigning.month))} className="mt-0.5 size-4 shrink-0 text-gold" />
                            )}
                          </span>
                          <span className="hidden truncate text-[0.8125rem] text-faint sm:block">{r.player.username}</span>
                        </span>
                      </Link>
                    </td>
                    <td className="px-3 py-3 text-right">
                      <Rating value={r.player.rating} provisional={r.player.provisional} className="font-display text-lg font-semibold" />
                      <span className="block text-[0.75rem] text-faint">±{r.player.rd}</span>
                    </td>
                    <td className={cn('hidden px-3 py-3 text-right tabular-nums sm:table-cell', r.trend > 0 ? 'text-win' : r.trend < 0 ? 'text-loss' : 'text-faint')}>
                      {r.games ? signed(r.trend) : ''}
                    </td>
                    <td className="hidden px-3 py-3 text-right text-muted tabular-nums whitespace-nowrap md:table-cell">
                      {r.wins} / {r.draws} / {r.losses}
                    </td>
                    <td className="hidden px-3 py-3 text-right tabular-nums md:table-cell">{r.games ? f.pct(score) : ''}</td>
                    <td className="hidden px-5 py-3 text-right text-muted whitespace-nowrap lg:table-cell">{r.lastPlayedAt ? f.relative(r.lastPlayedAt) : t.common.never}</td>
                  </tr>
                  </Fragment>
                )
              })}
            </tbody>
          </table>
        )}
      </Panel>
      {!online && (
        <div className="mt-6">
          <AwardsPanel />
        </div>
      )}
    </>
  )
}
