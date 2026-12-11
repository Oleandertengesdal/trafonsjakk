import type { ReactNode } from 'react'
import { Link } from 'react-router'
import { useQuery } from '@tanstack/react-query'
import { LOBBY_KEY } from '../api/lobbyCache'
import { YourMoves } from '../components/play/YourMoves'
import { ChevronRight, Clock, ListOrdered, Radio, Swords, TrendingUp, Trophy } from 'lucide-react'
import { gamesApi, leaderboardApi, liveApi, onlineApi, tournamentsApi, usersApi } from '../api/endpoints'
import { useAuth } from '../auth/AuthProvider'
import { MonthlyAwardCard } from '../components/awards/MonthlyAwardCard'
import { DailyPuzzleCard } from '../components/puzzle/DailyPuzzleCard'
import { YearBanner } from '../components/year/YearBanner'
import { TrafonFacade } from '../components/brand/TrafonFacade'
import { Avatar } from '../components/chess/Avatar'
import { GameActions } from '../components/chess/GameActions'
import { GameRow } from '../components/chess/GameRow'
import { LiveDot, LiveRow } from '../components/chess/Live'
import { PlayerLink, Rating } from '../components/chess/PlayerLink'
import { PlayerName } from '../components/chess/PlayerName'
import { FormStrip, ResultMark } from '../components/chess/ResultMark'
import { ButtonLink } from '../components/ui/Button'
import { EmptyState } from '../components/ui/EmptyState'
import { ErrorNotice } from '../components/ui/ErrorNotice'
import { Panel } from '../components/ui/Panel'
import { Skeleton, SkeletonRows } from '../components/ui/Skeleton'
import { signed } from '../i18n/format'
import { useI18n } from '../i18n/I18nProvider'
import { roundName } from '../i18n/rounds'
import { cn } from '../lib/cn'
import { RANKED_MIN_GAMES } from '../lib/ranking'
import { firstName as firstNameOf } from '../lib/names'
import { partOfDay } from '../lib/partOfDay'
import { useNow } from '../lib/useNow'
import { usePageTitle } from '../lib/usePageTitle'

export function HomePage() {
  const { me } = useAuth()
  const { t, f } = useI18n()
  usePageTitle(t.nav.home)
  const stats = useQuery({ queryKey: ['stats', me!.username], queryFn: () => usersApi.stats(me!.username) })
  const pending = useQuery({ queryKey: ['pending'], queryFn: gamesApi.pending })
  const myMatches = useQuery({ queryKey: ['myMatches'], queryFn: tournamentsApi.myMatches })
  const board = useQuery({ queryKey: ['leaderboard'], queryFn: () => leaderboardApi.get() })
  const recent = useQuery({ queryKey: ['games', 'recent'], queryFn: () => gamesApi.list({ size: 8 }) })
  const live = useQuery({ queryKey: ['live'], queryFn: liveApi.running, refetchInterval: 30_000 })
  const lobby = useQuery({ queryKey: LOBBY_KEY, queryFn: onlineApi.lobby, refetchInterval: 30_000 })

  // The greeting follows the time of day; checking every ten minutes is plenty
  const now = useNow(true, 600_000)
  const firstName = firstNameOf(me!.realName)
  const s = stats.data

  return (
    <div className="flex flex-col gap-6">
      {/* Online games waiting for your move come first: a daily game is easy to forget */}
      <YourMoves games={lobby.data?.myTurn ?? []} challenges={lobby.data?.challengesToMe ?? []} />

      {/* Rating hero: the facade */}
      <section className="brick relative overflow-hidden rounded-t-[2.5rem] rounded-b-panel text-on-accent shadow-lift">
        <TrafonFacade variant="line" className="pointer-events-none absolute right-[-1.5rem] bottom-[-1.25rem] hidden w-[23rem] text-on-accent/25 xl:block" />
        <div className="relative flex flex-col gap-6 p-6 sm:p-9">
          <div>
            <h1 className="font-display text-[1.625rem] leading-tight font-semibold tracking-[-0.02em] text-balance sm:text-[1.875rem]">
              {t.home.greeting[partOfDay(now)](firstName)}
            </h1>
            <p className="mt-4 text-[0.875rem] text-on-accent/75">{t.home.yourRating}</p>
            {s ? (
              <p className="rise font-display text-[4.25rem] leading-none font-bold tracking-[-0.04em] tabular-nums sm:text-[5.5rem]">
                {s.player.rating}
                {s.player.provisional && <span className="text-on-accent/60">?</span>}
                <span className="ml-2 align-top text-xl font-medium tracking-normal text-on-accent/60 sm:text-2xl">±{s.player.rd}</span>
              </p>
            ) : stats.isError ? (
              <p className="font-display text-[4.25rem] leading-none font-bold">{me!.rating}</p>
            ) : (
              <Skeleton className="mt-1 h-20 w-56 opacity-30" />
            )}
            {s && <p className="mt-3 text-[0.9375rem] text-on-accent/85">{s.player.rank ? t.home.ranked(s.player.rank) : t.home.provisional(RANKED_MIN_GAMES)}</p>}
          </div>

          {s && s.totals.games > 0 && (
            <dl aria-label={t.home.numbers} className="grid max-w-[38rem] grid-cols-2 gap-2 sm:grid-cols-4">
              <HeroTile label={t.home.tileGames} value={s.totals.games} />
              <HeroTile label={t.home.tileWinRate} value={f.pct(s.totals.winRate)} />
              <HeroTile label={t.home.tilePeak} value={s.peakRating} />
              <HeroTile
                label={t.home.tileNow}
                value={s.streaks.current.type && s.streaks.current.length > 0 ? t.home.streak(s.streaks.current.type, s.streaks.current.length) : t.home.noStreak}
                small
              />
            </dl>
          )}

          <div className="flex flex-wrap items-center gap-x-5 gap-y-3">
            {s && s.recentForm.length > 0 && (
              <span className="rounded-full bg-on-accent/95 px-2 py-1.5">
                <FormStrip form={[...s.recentForm].reverse()} />
              </span>
            )}
            <Link
              to={`/players/${me!.username}`}
              className="inline-flex items-center gap-1 text-[0.9375rem] font-semibold text-on-accent underline decoration-on-accent/40 underline-offset-4 hover:decoration-on-accent"
            >
              {t.home.seeStats}
              <ChevronRight aria-hidden className="size-4" />
            </Link>
          </div>
        </div>
      </section>

      <YearBanner />

      {(live.data?.length ?? 0) > 0 && (
        <Panel title={t.live.running} icon={<Radio />} action={<LiveDot label={t.live.liveBadge} />}>
          <ul className="divide-y divide-line px-5 pb-2">
            {live.data!.map((g) => (
              <LiveRow key={g.id} game={g} />
            ))}
          </ul>
        </Panel>
      )}

      {/* Things that need you */}
      {(pending.data?.length ?? 0) > 0 && (
        <Panel title={t.home.waitingTitle} icon={<Clock />} className="border-gold/50">
          <ul className="divide-y divide-line">
            {pending.data!.map((g) => (
              <li key={g.id} className="flex flex-col gap-3 px-5 py-4 sm:flex-row sm:items-center sm:justify-between">
                <div className="min-w-0">
                  <Link to={`/games/${g.id}`} className="flex flex-wrap items-center gap-x-2 font-medium hover:text-accent">
                    <PlayerName name={g.white.realName} /> <ResultMark result={g.result} className="text-accent" /> <PlayerName name={g.black.realName} />
                  </Link>
                  <p className="mt-0.5 flex items-start gap-1.5 text-[0.8125rem] text-muted">
                    <Clock aria-hidden className="mt-0.5 size-3.5 shrink-0" />
                    <span className="min-w-0 [overflow-wrap:anywhere]">
                      {t.home.loggedBy(g.reportedBy.realName, f.relative(g.createdAt))}
                      {g.autoConfirmAt && `, ${t.home.countsAutomatically(f.relative(g.autoConfirmAt))}`}
                    </span>
                  </p>
                </div>
                <div className="shrink-0">
                  <GameActions game={g} size="sm" />
                </div>
              </li>
            ))}
          </ul>
        </Panel>
      )}


      {(myMatches.data?.length ?? 0) > 0 && (
        <Panel title={t.home.toPlayTitle} icon={<Swords />}>
          <ul className="divide-y divide-line">
            {myMatches.data!.map((m) => {
              const opponent = m.white.id === me!.id ? m.black : m.white
              return (
                <li key={m.matchId} className="flex flex-wrap items-center gap-x-3 gap-y-2.5 px-5 py-3.5">
                  <div className="flex min-w-[min(100%,14rem)] flex-1 items-center gap-3">
                    <Swords aria-hidden className="size-4.5 shrink-0 text-muted" />
                    <div className="min-w-0">
                      <p className="font-medium [overflow-wrap:anywhere]">{t.home.versus(opponent.realName)}</p>
                      <p className="text-[0.8125rem] text-muted break-words">
                        {m.tournamentName}, {roundName(t, m.format, m.round, m.totalRounds)}
                        {m.needsReplay && <span className="text-gold">, {t.home.replayAfterDraw}</span>}
                      </p>
                    </div>
                  </div>
                  <ButtonLink to={`/log?match=${m.matchId}`} variant="secondary" size="sm" className="ml-auto shrink-0">
                    {t.home.logResult}
                  </ButtonLink>
                </li>
              )
            })}
          </ul>
        </Panel>
      )}

      {/* The way in to puzzles on a phone, whose bottom bar has no room for them */}
      <DailyPuzzleCard />

      <MonthlyAwardCard />

      <div className="grid grid-cols-1 gap-6 lg:grid-cols-[minmax(0,1.5fr)_minmax(0,1fr)]">
        <Panel
          title={t.home.latestGames}
          icon={<ListOrdered />}
          action={
            <Link to="/games" className="text-sm font-medium text-muted hover:text-accent">
              {t.home.allGames}
            </Link>
          }
        >
          {recent.isPending ? (
            <SkeletonRows rows={5} />
          ) : recent.isError ? (
            <ErrorNotice error={recent.error} onRetry={() => recent.refetch()} />
          ) : recent.data.content.length === 0 ? (
            <EmptyState
              icon={<Swords />}
              title={t.home.noGamesTitle}
              action={<ButtonLink to="/log">{t.nav.logGame}</ButtonLink>}
            >
              {t.home.noGamesBody}
            </EmptyState>
          ) : (
            <ul className="divide-y divide-line pb-2">
              {recent.data.content.map((g) => (
                <GameRow key={g.id} game={g} perspective={me!.username} />
              ))}
            </ul>
          )}
        </Panel>

        <Panel
          title={t.home.topOfTable}
          icon={<TrendingUp />}
          action={
            <Link to="/leaderboard" className="text-sm font-medium text-muted hover:text-accent">
              {t.home.fullTable}
            </Link>
          }
        >
          {board.isPending ? (
            <SkeletonRows rows={5} />
          ) : board.isError ? (
            <ErrorNotice error={board.error} onRetry={() => board.refetch()} />
          ) : (
            <ol className="px-2 pb-3">
              {board.data.slice(0, 6).map((row) => (
                <li key={row.player.id} className={cn('flex items-center gap-3 rounded-control px-3 py-2.5', row.player.id === me!.id && 'bg-accent-soft/60')}>
                  <span className={cn('w-5 text-right font-display font-semibold tabular-nums', row.rank === 1 ? 'text-accent' : 'text-faint')}>
                    {row.rank ?? '–'}
                  </span>
                  <Avatar name={row.player.realName} seed={row.player.username} size="sm" />
                  <PlayerLink player={row.player} showAvatar={false} fit="line" nickname="below" className="flex-1" />
                  <Rating value={row.player.rating} provisional={row.player.provisional} className="shrink-0 font-medium" />
                  <span className={cn('w-10 text-right text-[0.8125rem] tabular-nums', row.trend > 0 ? 'text-win' : row.trend < 0 ? 'text-loss' : 'text-faint')}>
                    {row.games > 0 ? signed(row.trend) : ''}
                  </span>
                </li>
              ))}
            </ol>
          )}
        </Panel>
      </div>

      <ActiveTournaments />
    </div>
  )
}

function ActiveTournaments() {
  const { t } = useI18n()
  const q = useQuery({ queryKey: ['tournaments'], queryFn: tournamentsApi.list })
  const active = q.data?.filter((x) => x.status === 'IN_PROGRESS' || x.status === 'REGISTRATION') ?? []
  if (q.isPending || active.length === 0) return null
  return (
    <Panel title={t.home.tournaments} icon={<Trophy />}>
      <ul className="grid grid-cols-1 gap-px bg-line sm:grid-cols-2">
        {active.map((x) => (
          <li key={x.id} className="bg-surface sm:[&:last-child:nth-child(odd)]:col-span-2">
            <Link to={`/tournaments/${x.id}`} className="flex items-center gap-3 px-5 py-4 hover:bg-raised/70">
              <Trophy aria-hidden className="size-5 shrink-0 text-accent" />
              <div className="min-w-0">
                <p className="font-medium break-words">{x.name}</p>
                <p className="text-[0.8125rem] text-muted">
                  {t.format[x.format]}, {t.common.players(x.participantCount)}. {t.tournamentStatus[x.status]}
                </p>
              </div>
            </Link>
          </li>
        ))}
      </ul>
    </Panel>
  )
}

/** One number on the facade: a small label over a big value. */
function HeroTile({ label, value, small }: { label: string; value: ReactNode; small?: boolean }) {
  return (
    <div className="flex min-w-0 flex-col justify-between gap-1 rounded-control bg-black/12 px-3.5 py-2.5 ring-1 sm:py-3 ring-on-accent/15 ring-inset">
      <dt className="text-[0.8125rem] text-on-accent/75">{label}</dt>
      <dd className={cn('font-display leading-tight font-semibold tabular-nums', small ? 'text-base text-balance sm:text-[1.0625rem]' : 'text-[1.375rem] sm:text-[1.625rem]')}>{value}</dd>
    </div>
  )
}
