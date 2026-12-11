import { useState, type ReactNode } from 'react'
import { Link, useParams } from 'react-router'
import { useQuery } from '@tanstack/react-query'
import { Crown, Flame, Skull, Swords, Target, Trophy } from 'lucide-react'
import { analysisApi, gamesApi, usersApi } from '../api/endpoints'
import type { GameMode, Stats, Tally } from '../api/types'
import { AwardBadges } from '../components/awards/AwardBadges'
import { reviewYear } from '../components/year/season'
import { ActivityBars } from '../components/chess/ActivityBars'
import { Avatar } from '../components/chess/Avatar'
import { GameRow } from '../components/chess/GameRow'
import { Rating } from '../components/chess/PlayerLink'
import { RatingChart } from '../components/chess/RatingChart'
import { FormStrip } from '../components/chess/ResultMark'
import { EmptyState } from '../components/ui/EmptyState'
import { ErrorNotice } from '../components/ui/ErrorNotice'
import { Panel } from '../components/ui/Panel'
import { Segmented } from '../components/ui/Segmented'
import { Skeleton } from '../components/ui/Skeleton'
import { StatTile } from '../components/ui/StatTile'
import { Sparkline } from '../components/year/Sparkline'
import { useI18n } from '../i18n/I18nProvider'
import { cn } from '../lib/cn'
import { isNotFound } from '../api/client'
import { NotFoundPage } from './NotFoundPage'
import { PlayerName } from '../components/chess/PlayerName'
import { firstName, plainName } from '../lib/names'
import { usePageTitle } from '../lib/usePageTitle'

export function ProfilePage() {
  const username = useParams().username ?? ''
  const { t, f } = useI18n()
  const pr = t.profile
  const q = useQuery({ queryKey: ['stats', username], queryFn: () => usersApi.stats(username), enabled: !!username })
  const games = useQuery({ queryKey: ['games', { player: username, page: 0, size: 8 }], queryFn: () => gamesApi.list({ player: username, size: 8 }), enabled: !!username })
  usePageTitle(q.data ? plainName(q.data.player.realName) : null)

  if (q.isPending) return <ProfileSkeleton />
  if (q.isError) {
    if (isNotFound(q.error)) return <NotFoundPage what="player" />
    return (
      <Panel>
        <ErrorNotice error={q.error} onRetry={() => q.refetch()} />
      </Panel>
    )
  }
  const s = q.data
  const p = s.player
  const played = s.totals.games > 0

  return (
    <div className="flex flex-col gap-6">
      {/* Identity + rating: an arched card under a strip of the brick facade */}
      <section className="overflow-hidden rounded-t-[2.5rem] rounded-b-panel border border-line bg-surface shadow-panel">
        <div aria-hidden className="brick h-14 sm:h-20" />
        <div className="grid grid-cols-1 gap-5 px-5 pb-5 sm:px-7 sm:pb-6 lg:grid-cols-[minmax(0,1fr)_auto] lg:items-end lg:gap-8">
          <div className="min-w-0">
            <Avatar name={p.realName} seed={p.username} size="xl" className="-mt-12 ring-4 ring-surface sm:-mt-14" />
            <h1 className="mt-3 font-display text-[1.875rem] leading-[1.1] font-bold tracking-[-0.025em] sm:text-[2.25rem]">
              <PlayerName name={p.realName} nickname="below" />
            </h1>
            <p className="mt-1.5 text-[0.9375rem] text-muted [overflow-wrap:anywhere]">
              {pr.memberSince(p.username, f.date(p.memberSince))}
              {p.role === 'ADMIN' && <span className="ml-2 rounded-md bg-raised px-1.5 py-0.5 text-[0.75rem] text-muted">{t.common.admin}</span>}
            </p>
          </div>
          <dl className="grid grid-cols-2 gap-2 sm:grid-cols-[repeat(auto-fit,minmax(8rem,1fr))] lg:w-[35rem]">
            <StatTile
              label={p.rank ? pr.rank(p.rank) : pr.provisional}
              value={<Rating value={p.rating} provisional={p.provisional} />}
              sub={pr.deviation(p.rd)}
              size="lg"
            >
              {s.ratingHistory.length > 2 && (
                <Sparkline
                  start={s.ratingHistory.slice(-30)[0].rating}
                  points={s.ratingHistory.slice(-30).slice(1).map((r) => r.rating)}
                  className="h-7 w-full max-w-[9rem] text-accent"
                />
              )}
            </StatTile>
            <StatTile label={pr.peak} value={s.peakRating} valueClassName="text-accent" sub={pr.low(s.lowestRating)} />
            {p.online.games > 0 && (
              <StatTile
                label={p.online.rank ? pr.onlineRank(p.online.rank) : pr.onlineRating}
                value={<Rating value={p.online.rating} provisional={p.online.provisional} />}
                sub={pr.onlineGames(p.online.games)}
              />
            )}
            {played && <StatTile label={pr.games} value={s.totals.games} sub={`${f.pct(s.totals.winRate)} ${pr.winRate}`} />}
          </dl>
        </div>
      </section>

      <div className="flex flex-wrap items-center gap-x-4 gap-y-3">
        <AwardBadges username={p.username} />
        {played && (
          <Link to={`/year/${reviewYear().year}/${p.username}`} className="text-[0.9375rem] font-medium text-accent hover:underline">
            {t.year.profileLink(reviewYear().year)}
          </Link>
        )}
        {played && (
          <Link to={`/openings?player=${encodeURIComponent(p.username)}`} className="text-[0.9375rem] font-medium text-accent hover:underline">
            {pr.openingsLink}
          </Link>
        )}
      </div>

      {!played ? (
        <Panel>
          <EmptyState icon={<Swords />} title={pr.noGamesTitle(firstName(p.realName))}>
            {pr.noGamesBody}
          </EmptyState>
        </Panel>
      ) : (
        <>
          <div className="grid grid-cols-1 gap-6 lg:grid-cols-[minmax(0,1fr)_20rem]">
            <RatingPanel stats={s} />
            <RecordPanel stats={s} />
          </div>

          <div className="grid grid-cols-1 gap-6 md:grid-cols-2">
            <ColoursPanel stats={s} />
            <StreaksPanel stats={s} />
          </div>

          <div className="grid grid-cols-1 gap-6 lg:grid-cols-[minmax(0,1fr)_20rem]">
            <HeadToHeadPanel stats={s} />
            <HighlightsPanel stats={s} />
          </div>

          <div className="grid grid-cols-1 gap-6 lg:grid-cols-[minmax(0,1fr)_20rem]">
            <Panel title={pr.gamesPerMonth}>
              <div className="px-3 pt-1 pb-3">
                <ActivityBars activity={s.activity} />
              </div>
            </Panel>
            <AccuracyPanel username={p.username} />
          </div>
        </>
      )}

      <Panel
        title={pr.recentGames}
        action={
          <Link to={`/games?player=${encodeURIComponent(p.username)}`} className="text-sm text-muted hover:text-accent">
            {pr.allGames}
          </Link>
        }
      >
        {games.data && games.data.content.length > 0 ? (
          <ul className="divide-y divide-line pb-2">
            {games.data.content.map((g) => (
              <GameRow key={g.id} game={g} perspective={p.username} />
            ))}
          </ul>
        ) : games.isPending ? (
          <div className="p-5">
            <Skeleton className="h-10" />
          </div>
        ) : games.isError ? (
          <ErrorNotice error={games.error} onRetry={() => games.refetch()} />
        ) : (
          <p className="px-5 pb-5 text-[0.9375rem] text-muted">{pr.noRecentGames}</p>
        )}
      </Panel>
    </div>
  )
}

/** Average engine accuracy over the analysed, confirmed games, and the best-played one. */
function AccuracyPanel({ username }: { username: string }) {
  const { t, f } = useI18n()
  const pr = t.profile
  const q = useQuery({ queryKey: ['accuracy', username], queryFn: () => analysisApi.player(username) })
  return (
    <Panel title={pr.accuracy} className="flex flex-col">
      <div className="flex flex-1 flex-col gap-4 px-5 pt-3 pb-5">
        {q.isPending ? (
          <Skeleton className="h-16" />
        ) : q.isError ? (
          <ErrorNotice error={q.error} onRetry={() => q.refetch()} />
        ) : q.data.average === null || !q.data.best ? (
          <p className="text-[0.9375rem] text-muted">{pr.noAccuracy}</p>
        ) : (
          <>
            <div>
              <p className="font-display text-[2.5rem] leading-none font-bold tabular-nums">{f.pct(q.data.average / 100)}</p>
              <p className="mt-1.5 text-[0.9375rem] text-muted">{pr.accuracyOver(q.data.games)}</p>
            </div>
            <div className="mt-auto border-t border-line pt-4 text-[0.9375rem]">
              <p className="text-muted">{pr.bestGame}</p>
              <Link to={`/games/${q.data.best.gameId}`} className="mt-0.5 flex items-baseline justify-between gap-3 hover:text-accent">
                <span className="min-w-0 [overflow-wrap:anywhere]">{pr.bestGameAgainst(plainName(q.data.best.opponent.realName), f.date(q.data.best.playedAt))}</span>
                <span className="shrink-0 font-display font-semibold tabular-nums">{f.pct(q.data.best.accuracy / 100)}</span>
              </Link>
            </div>
          </>
        )}
      </div>
    </Panel>
  )
}

function RecordPanel({ stats: s }: { stats: Stats }) {
  const { t, f } = useI18n()
  const pr = t.profile
  const tt = s.totals
  const seg = (n: number) => `${(n / tt.games) * 100}%`
  return (
    <Panel title={pr.record} className="flex flex-col">
      <div className="flex flex-1 flex-col gap-5 px-5 pt-3 pb-5">
        <div className="flex items-baseline justify-between">
          <p className="font-display text-[2.5rem] leading-none font-bold tabular-nums">{f.pct(tt.winRate)}</p>
          <p className="text-[0.9375rem] text-muted">{pr.winRate}</p>
        </div>
        <div className="flex h-3 gap-[2px] overflow-hidden rounded-full" role="img" aria-label={pr.recordBar(tt.wins, tt.draws, tt.losses)}>
          {tt.wins > 0 && <span className="bg-win" style={{ width: seg(tt.wins) }} />}
          {tt.draws > 0 && <span className="bg-draw" style={{ width: seg(tt.draws) }} />}
          {tt.losses > 0 && <span className="bg-loss" style={{ width: seg(tt.losses) }} />}
        </div>
        <dl className="grid grid-cols-3 gap-2 text-center">
          <Count label={pr.wins} value={tt.wins} swatch="bg-win" />
          <Count label={pr.draws} value={tt.draws} swatch="bg-draw" />
          <Count label={pr.losses} value={tt.losses} swatch="bg-loss" />
        </dl>
        <div className="mt-auto flex items-center justify-between gap-3 border-t border-line pt-4 text-[0.9375rem]">
          <span className="text-muted">{pr.score}</span>
          <span className="text-right font-medium tabular-nums">{pr.scoreOf(f.pct(tt.scorePct), tt.games)}</span>
        </div>
        <div className="flex flex-col gap-2 text-[0.9375rem]">
          <span className="text-muted">{pr.form}</span>
          <FormStrip form={[...s.recentForm].reverse()} />
        </div>
      </div>
    </Panel>
  )
}

function Count({ label, value, swatch }: { label: string; value: number; swatch: string }) {
  return (
    <div className="flex flex-col-reverse rounded-control bg-raised/70 py-2.5">
      <dt className="flex items-center justify-center gap-1.5 text-[0.8125rem] text-muted">
        <span aria-hidden className={cn('size-2 rounded-full', swatch)} />
        {label}
      </dt>
      <dd className="font-display text-xl font-semibold tabular-nums">{value}</dd>
    </div>
  )
}

function ColoursPanel({ stats: s }: { stats: Stats }) {
  const { t } = useI18n()
  return (
    <Panel title={t.profile.colours}>
      <div className="grid grid-cols-2 gap-px bg-line">
        <ColourColumn label={t.common.white} tally={s.white} favourite={s.favoriteColor === 'WHITE'} light />
        <ColourColumn label={t.common.black} tally={s.black} favourite={s.favoriteColor === 'BLACK'} />
      </div>
    </Panel>
  )
}

function ColourColumn({ label, tally, favourite, light }: { label: string; tally: Tally; favourite: boolean; light?: boolean }) {
  const { t, f } = useI18n()
  const pr = t.profile
  return (
    <div className="bg-surface px-5 py-5">
      <div className="flex flex-wrap items-center gap-2">
        <span aria-hidden className={cn('size-4 rounded-[4px] border border-faint', light ? 'bg-trim' : 'bg-roof')} />
        <span className="font-medium">{label}</span>
        {favourite && <span className="text-[0.8125rem] text-accent sm:ml-auto">{pr.strongerSide}</span>}
      </div>
      <p className="mt-4 font-display text-[2rem] leading-none font-bold tabular-nums">{tally.games ? f.pct(tally.scorePct) : '–'}</p>
      <p className="mt-1 text-[0.8125rem] text-muted">{pr.scoreIn(tally.games)}</p>
      <p className="mt-3 text-[0.9375rem] text-muted tabular-nums">
        <span className="text-ink">{tally.wins}</span> {pr.colourWords.won}, <span className="text-ink">{tally.draws}</span> {pr.colourWords.drawn},{' '}
        <span className="text-ink">{tally.losses}</span> {pr.colourWords.lost}
      </p>
    </div>
  )
}

function StreaksPanel({ stats: s }: { stats: Stats }) {
  const { t } = useI18n()
  const pr = t.profile
  const c = s.streaks.current
  const currentText = c.type === null ? t.outcome.noGames : pr.currentStreak(c.type, c.length)
  return (
    <Panel title={pr.streaks}>
      <div className="px-5 pt-2 pb-5">
        <p className={cn('flex items-center gap-2 text-[0.9375rem]', c.type === 'WIN' ? 'text-win' : c.type === 'LOSS' ? 'text-loss' : 'text-muted')}>
          <Flame aria-hidden className="size-4.5 shrink-0" /> {pr.rightNow(currentText)}
        </p>
        <dl className="mt-4 grid grid-cols-3 gap-4">
          <Streak label={pr.longestWin} value={s.streaks.longestWin} tone="text-win" />
          <Streak label={pr.longestUnbeaten} value={s.streaks.longestUnbeaten} tone="text-ink" />
          <Streak label={pr.longestLoss} value={s.streaks.longestLoss} tone="text-loss" />
        </dl>
      </div>
    </Panel>
  )
}

function Streak({ label, value, tone }: { label: string; value: number; tone: string }) {
  return (
    <div className="flex flex-col-reverse">
      <dt className="mt-1.5 text-[0.8125rem] leading-snug text-muted">{label}</dt>
      <dd className={cn('font-display text-[2rem] leading-none font-bold tabular-nums', tone)}>{value}</dd>
    </div>
  )
}

function HeadToHeadPanel({ stats: s }: { stats: Stats }) {
  const { t, f } = useI18n()
  const pr = t.profile
  return (
    <Panel title={pr.headToHead}>
      <table className="w-full text-[0.9375rem]">
        <caption className="sr-only">{pr.h2hCaption}</caption>
        <thead>
          <tr className="text-left text-[0.8125rem] text-muted">
            <th scope="col" className="px-5 py-2 font-medium">{pr.opponent}</th>
            <th scope="col" className="px-3 py-2 text-right font-medium">{pr.games}</th>
            <th scope="col" className="hidden px-3 py-2 text-right font-medium whitespace-nowrap sm:table-cell">{t.leaderboard.wdl}</th>
            <th scope="col" className="px-5 py-2 text-right font-medium sm:text-left">{pr.score}</th>
          </tr>
        </thead>
        <tbody>
          {s.headToHead.map((h) => (
            <tr key={h.opponent.id} className="border-t border-line">
              <td className="w-full max-w-0 px-5 py-2.5">
                <Link
                  to={`/rivalry/${encodeURIComponent(s.player.username)}/${encodeURIComponent(h.opponent.username)}`}
                  title={pr.rivalryHint(h.opponent.realName)}
                  className="flex min-w-[8rem] items-center gap-2.5 hover:text-accent"
                >
                  <Avatar name={h.opponent.realName} seed={h.opponent.username} size="sm" />
                  <PlayerName name={h.opponent.realName} fit="clamp" nickname="hide" />
                </Link>
              </td>
              <td className="px-3 py-2.5 text-right tabular-nums">{h.games}</td>
              <td className="hidden px-3 py-2.5 text-right text-muted tabular-nums whitespace-nowrap sm:table-cell">
                {h.wins} / {h.draws} / {h.losses}
              </td>
              <td className="px-5 py-2.5">
                <div className="flex items-center gap-2 sm:w-40">
                  <div className="relative hidden h-1.5 flex-1 overflow-hidden rounded-full bg-raised sm:block">
                    <span
                      className={cn('absolute inset-y-0 left-0 rounded-full', h.scorePct > 0.5 ? 'bg-win' : h.scorePct < 0.5 ? 'bg-loss' : 'bg-draw')}
                      style={{ width: `${Math.max(h.scorePct * 100, 3)}%` }}
                    />
                  </div>
                  <span className="ml-auto w-12 text-right text-[0.8125rem] tabular-nums">{f.pct(h.scorePct)}</span>
                </div>
              </td>
            </tr>
          ))}
        </tbody>
      </table>
    </Panel>
  )
}

function HighlightsPanel({ stats: s }: { stats: Stats }) {
  const { t, f } = useI18n()
  const pr = t.profile
  const items: { icon: ReactNode; label: string; value: ReactNode }[] = []
  if (s.bestWin)
    items.push({
      icon: <Target className="text-win" />,
      label: pr.bestWin,
      value: (
        <Link to={`/games/${s.bestWin.gameId}`} className="hover:text-accent">
          {pr.bestWinValue(plainName(s.bestWin.opponent.realName), s.bestWin.opponentRating)}
        </Link>
      ),
    })
  if (s.nemesis) items.push({ icon: <Skull className="text-loss" />, label: pr.nemesis, value: pr.nemesisValue(plainName(s.nemesis.opponent.realName), s.nemesis.losses) })
  if (s.favoriteVictim)
    items.push({
      icon: <Crown className="text-gold" />,
      label: pr.favouriteOpponent,
      value: pr.favouriteOpponentValue(plainName(s.favoriteVictim.opponent.realName), s.favoriteVictim.wins),
    })
  if (s.favoriteOpening)
    items.push({
      icon: <Swords className="text-muted" />,
      label: pr.mostPlayedOpening,
      value: pr.openingValue(s.favoriteOpening.name, s.favoriteOpening.games, f.pct(s.favoriteOpening.scorePct)),
    })
  items.push({ icon: <Trophy className="text-accent" />, label: pr.tournamentsWon, value: s.tournamentWins === 0 ? pr.noneYet : String(s.tournamentWins) })
  return (
    <Panel title={pr.highlights}>
      <ul className="flex flex-col gap-4 px-5 pt-2 pb-5">
        {items.map((it) => (
          <li key={it.label} className="flex gap-3">
            <span aria-hidden className="mt-0.5 [&_svg]:size-4.5">
              {it.icon}
            </span>
            <div className="min-w-0">
              <p className="text-[0.8125rem] text-muted">{it.label}</p>
              <p className="text-[0.9375rem] [overflow-wrap:anywhere]">{it.value}</p>
            </div>
          </li>
        ))}
      </ul>
    </Panel>
  )
}

function ProfileSkeleton() {
  const { t } = useI18n()
  return (
    <div className="flex flex-col gap-6" role="status" aria-label={t.profile.loadingProfile}>
      <div className="flex items-center gap-4">
        <Skeleton className="h-[4.75rem] w-16 rounded-t-full rounded-b-[8px]" />
        <div className="flex flex-col gap-2">
          <Skeleton className="h-8 w-56" />
          <Skeleton className="h-4 w-40" />
        </div>
      </div>
      <div className="grid grid-cols-1 gap-6 lg:grid-cols-[minmax(0,1fr)_20rem]">
        <Skeleton className="h-80 rounded-panel" />
        <Skeleton className="h-80 rounded-panel" />
      </div>
    </div>
  )
}

/** The rating graph: over the board, or the online rating's own line for someone who has played online. */
function RatingPanel({ stats }: { stats: Stats }) {
  const { t } = useI18n()
  const pr = t.profile
  const hasOnline = stats.onlineRatingHistory.length > 0
  const hasBoard = stats.ratingHistory.length > 0
  const [pool, setPool] = useState<GameMode>(hasBoard || !hasOnline ? 'OTB' : 'ONLINE')
  return (
    <Panel
      title={pr.ratingOverTime}
      action={
        hasOnline ? (
          <div className="w-56">
            <Segmented
              label={pr.graphPool}
              hideLabel
              value={pool}
              onChange={setPool}
              options={[
                { value: 'OTB', label: t.leaderboard.pools.OTB },
                { value: 'ONLINE', label: t.leaderboard.pools.ONLINE },
              ]}
            />
          </div>
        ) : undefined
      }
    >
      <div className="px-2 pt-2 pb-4 sm:px-4">
        {pool === 'ONLINE' ? (
          <RatingChart
            history={stats.onlineRatingHistory}
            memberSince={stats.onlineRatingHistory[0]?.date ?? stats.player.memberSince}
            startRating={stats.onlineStartRating ?? 1500}
          />
        ) : (
          <RatingChart history={stats.ratingHistory} memberSince={stats.player.memberSince} />
        )}
      </div>
    </Panel>
  )
}
