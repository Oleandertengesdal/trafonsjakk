import { useState } from 'react'
import { Link, useParams } from 'react-router'
import { useMutation, useQuery } from '@tanstack/react-query'
import { CalendarClock, Crown, LogOut, Play, SkipForward, Trophy, UserMinus, UserPlus, XCircle } from 'lucide-react'
import { tournamentsApi } from '../api/endpoints'
import { invalidateResults } from '../api/queryClient'
import type { Match, TournamentDetail } from '../api/types'
import { useAuth } from '../auth/AuthProvider'
import { Avatar } from '../components/chess/Avatar'
import { Bracket } from '../components/chess/Bracket'
import { Crosstable } from '../components/chess/Crosstable'
import { Rating } from '../components/chess/PlayerLink'
import { ResultMark } from '../components/chess/ResultMark'
import { PageHeader } from '../components/layout/PageHeader'
import { Button } from '../components/ui/Button'
import { Dialog } from '../components/ui/Dialog'
import { Panel } from '../components/ui/Panel'
import { useToast } from '../components/ui/Toast'
import { useI18n } from '../i18n/I18nProvider'
import { roundName } from '../i18n/rounds'
import { useErrorText } from '../i18n/useErrorText'
import { cn } from '../lib/cn'
import { NotFoundPage } from './NotFoundPage'
import { PlayerName } from '../components/chess/PlayerName'
import { plainName } from '../lib/names'
import { usePageTitle } from '../lib/usePageTitle'
import { BackLink } from '../components/feedback/BackLink'
import { DetailSkeleton, queryFallback } from '../components/feedback/PageState'
import { OnlineRound } from '../components/tournament/OnlineRound'
import { clockLabel } from '../i18n/rounds'
import { useNow } from '../lib/useNow'

type Action = 'join' | 'leave' | 'start' | 'cancel' | 'next-round' | 'withdraw'

/**
 * How often an online tournament's page asks again: while games are being played the cards follow them (every
 * 4 s with a clock, every 30 s for daily games); one that starts by itself is checked every 30 s before then.
 */
function tournamentPollMs(d: TournamentDetail | undefined): number | false {
  if (!d || d.summary.mode !== 'ONLINE') return false
  if (d.summary.status === 'IN_PROGRESS') return d.summary.timeControl?.kind === 'LIVE' ? 4_000 : 30_000
  if (d.summary.status === 'REGISTRATION' && d.summary.autoStart) return 30_000
  return false
}

export function TournamentDetailPage() {
  const { id: rawId } = useParams()
  const id = Number(rawId)
  const valid = Number.isInteger(id) && id > 0
  const { t } = useI18n()
  const td = t.tournamentDetail
  const q = useQuery({
    queryKey: ['tournament', id],
    queryFn: () => tournamentsApi.get(id),
    enabled: valid,
    refetchInterval: (query) => tournamentPollMs(query.state.data),
  })
  usePageTitle(q.data?.summary.name)

  if (!valid) return <NotFoundPage what="tournament" />
  const state = queryFallback(q, { skeleton: <DetailSkeleton />, notFound: <NotFoundPage what="tournament" /> })
  if (state) return state
  const d = q.data!
  const s = d.summary
  const formatLabel = s.doubleRoundRobin ? `${t.format[s.format]} (${t.format.double})` : t.format[s.format]
  const online = s.mode === 'ONLINE' && s.timeControl !== null

  return (
    <div className="flex flex-col gap-6">
      <div>
        <BackLink to="/tournaments" className="mb-3">{t.nav.tournaments}</BackLink>
        <PageHeader
          icon={<Trophy />}
          title={s.name}
          description={
            <>
              {td.meta(formatLabel, t.common.players(s.participantCount), plainName(s.createdBy.realName))}{' '}
              {online && `${td.onlineMeta(s.timeControl!.kind === 'DAILY' ? td.dailyClock(s.timeControl!.daysPerMove) : clockLabel(t, s.timeControl!), s.rated)} `}
              <span className={cn(s.status === 'IN_PROGRESS' && 'text-win', s.status === 'REGISTRATION' && 'text-gold')}>
                {t.tournamentStatus[s.status]}
                {s.status === 'IN_PROGRESS' &&
                  (s.format === 'SWISS'
                    ? ` ${td.roundProgress(d.rounds.length, d.totalRounds)}`
                    : d.totalMatches > 0 && ` ${td.progress(d.completedMatches, d.totalMatches)}`)}
              </span>
            </>
          }
          action={<Actions detail={d} />}
        />
      </div>

      {s.winner && (
        <div className="brick flex items-center gap-4 rounded-t-[2rem] rounded-b-panel px-6 py-5 text-on-accent">
          <Crown aria-hidden className="size-8 shrink-0" />
          <div className="min-w-0">
            <p className="text-[0.8125rem] text-on-accent/80">{td.champion}</p>
            <Link to={`/players/${s.winner.username}`} className="block font-display text-2xl font-bold hover:underline">
              <PlayerName name={s.winner.realName} />
            </Link>
          </div>
        </div>
      )}

      {online && s.status === 'REGISTRATION' && s.startsAt && <StartsAt detail={d} />}

      {online && s.status === 'IN_PROGRESS' && <RoundControls detail={d} />}
      {online && s.onlineRound !== null && s.status !== 'CANCELLED' && <OnlineRound detail={d} receivedAt={q.dataUpdatedAt} />}

      {s.status === 'REGISTRATION' ? (
        <Panel title={td.signedUp}>
          {d.participants.length === 0 ? (
            <p className="px-5 pb-5 text-muted">{td.nobody}</p>
          ) : (
            <ul className="grid grid-cols-1 gap-1 p-2 sm:grid-cols-2 lg:grid-cols-3">
              {d.participants.map(({ player }) => (
                <li key={player.id} className="flex items-center gap-3 rounded-control px-3 py-2.5">
                  <Avatar name={player.realName} seed={player.username} size="sm" />
                  <Link to={`/players/${player.username}`} className="min-w-0 flex-1 hover:text-accent">
                    <PlayerName name={player.realName} fit="clamp" nickname="below" />
                  </Link>
                  <Rating value={player.rating} provisional={player.provisional} className="shrink-0 text-sm text-muted" />
                </li>
              ))}
            </ul>
          )}
        </Panel>
      ) : s.format === 'ROUND_ROBIN' ? (
        <RoundRobinView detail={d} />
      ) : s.format === 'SWISS' ? (
        <SwissView detail={d} />
      ) : (
        <Panel title={td.bracket}>
          <Bracket detail={d} />
        </Panel>
      )}
    </div>
  )
}

function Actions({ detail: d }: { detail: TournamentDetail }) {
  const { t } = useI18n()
  const td = t.tournamentDetail
  const errorText = useErrorText()
  const toast = useToast()
  const [confirmCancel, setConfirmCancel] = useState(false)
  const [confirmWithdraw, setConfirmWithdraw] = useState(false)
  const id = d.summary.id
  const online = d.summary.mode === 'ONLINE'
  const run = useMutation({
    mutationFn: (a: Action) => tournamentsApi.action(id, a),
    onSuccess: async (res, a) => {
      setConfirmCancel(false)
      setConfirmWithdraw(false)
      await invalidateResults()
      const message = {
        join: td.joined,
        leave: td.left,
        start: online ? td.startedOnline : td.started,
        cancel: td.cancelled,
        'next-round': td.roundStarted(res.summary.onlineRound ?? 0),
        withdraw: td.withdrawn,
      }[a]
      // Left by mistake: sign-up is still open, so joining again is the undo (the server refuses if it filled up)
      if (a === 'leave') toast(message, { action: { label: t.common.undo, onClick: () => run.mutate('join') } })
      else toast(message)
    },
    onError: (e) => toast(errorText(e), 'error'),
  })
  const reg = d.summary.status === 'REGISTRATION'
  const busy = (a: Action) => run.isPending && run.variables === a
  return (
    <div className="flex flex-wrap gap-2">
      {reg && d.canJoin && (
        <Button variant="secondary" onClick={() => run.mutate('join')} loading={busy('join')} disabled={run.isPending}>
          <UserPlus aria-hidden className="size-4.5" /> {td.join}
        </Button>
      )}
      {reg && d.joined && (
        <Button variant="ghost" onClick={() => run.mutate('leave')} loading={busy('leave')} disabled={run.isPending}>
          <UserMinus aria-hidden className="size-4.5" /> {td.leave}
        </Button>
      )}
      {reg && d.canManage && (
        <Button onClick={() => run.mutate('start')} loading={busy('start')} disabled={run.isPending}>
          <Play aria-hidden className="size-4.5" /> {td.start}
        </Button>
      )}
      {d.canStartNextRound && d.nextRound !== null && (
        <Button onClick={() => run.mutate('next-round')} loading={busy('next-round')} disabled={run.isPending}>
          <SkipForward aria-hidden className="size-4.5" /> {td.startRound(d.nextRound)}
        </Button>
      )}
      {d.canWithdraw && (
        <Button variant="ghost" onClick={() => setConfirmWithdraw(true)} disabled={run.isPending}>
          <LogOut aria-hidden className="size-4.5" /> {td.withdraw}
        </Button>
      )}
      {d.canManage && (
        <Button variant="danger" onClick={() => setConfirmCancel(true)} disabled={run.isPending}>
          <XCircle aria-hidden className="size-4.5" /> {td.cancel}
        </Button>
      )}
      <Dialog open={confirmWithdraw} onClose={() => setConfirmWithdraw(false)} title={td.withdrawTitle}>
        <p className="text-[0.9375rem] text-muted">{td.withdrawBody}</p>
        <div className="mt-5 flex justify-end gap-2">
          <Button variant="ghost" onClick={() => setConfirmWithdraw(false)}>
            {td.stay}
          </Button>
          <Button variant="danger" onClick={() => run.mutate('withdraw')} loading={busy('withdraw')}>
            {td.withdraw}
          </Button>
        </div>
      </Dialog>
      <Dialog open={confirmCancel} onClose={() => setConfirmCancel(false)} title={td.cancelTitle}>
        <p className="text-[0.9375rem] text-muted">{online && d.summary.status === 'IN_PROGRESS' ? td.cancelBodyOnline : td.cancelBody}</p>
        <div className="mt-5 flex justify-end gap-2">
          <Button variant="ghost" onClick={() => setConfirmCancel(false)}>
            {td.keep}
          </Button>
          <Button variant="danger" onClick={() => run.mutate('cancel')} loading={busy('cancel')}>
            {td.cancel}
          </Button>
        </div>
      </Dialog>
    </div>
  )
}

/** A clock tournament with an agreed start: when, prominently, and whether it starts by itself. */
function StartsAt({ detail: d }: { detail: TournamentDetail }) {
  const { t, f } = useI18n()
  const td = t.tournamentDetail
  const s = d.summary
  const min = s.format === 'SINGLE_ELIMINATION' ? 2 : 3
  // Once the time has passed it's the organiser who starts it (the server stops waiting after a quarter of an hour)
  const now = useNow(true, 30_000)
  const passed = Date.parse(s.startsAt!) <= now
  return (
    <div className="flex items-start gap-4 rounded-panel border-2 border-brand/50 bg-accent-soft px-5 py-4">
      <CalendarClock aria-hidden className="mt-0.5 size-7 shrink-0 text-accent" />
      <div className="min-w-0">
        <p className="font-display text-xl font-semibold [overflow-wrap:anywhere]">{td.startsAt(f.dateTime(s.startsAt!))}</p>
        <p className="mt-0.5 text-[0.9375rem] text-muted">{passed ? td.startTimePassed : s.autoStart ? td.startsItself(min) : td.organiserStarts}</p>
      </div>
    </div>
  )
}

/** Online, rounds started by hand: the round is over, and the organiser starts the next one (or everyone waits). */
function RoundControls({ detail: d }: { detail: TournamentDetail }) {
  const td = useI18n().t.tournamentDetail
  if (d.summary.autoAdvance || d.nextRound === null) return null
  return (
    <p role="status" className="rounded-control border border-gold/40 bg-gold/10 px-4 py-3 text-[0.9375rem] [overflow-wrap:anywhere]">
      {d.canStartNextRound ? td.roundOver(d.nextRound) : td.waitingForOrganiser(d.nextRound)}
    </p>
  )
}

function RoundRobinView({ detail: d }: { detail: TournamentDetail }) {
  const { t } = useI18n()
  const td = t.tournamentDetail
  const all = d.rounds.flatMap((r) => r.matches)
  return (
    <>
      <Panel title={td.standings}>
        <div className="pb-2">
          <Crosstable standings={d.standings ?? []} matches={all} />
        </div>
      </Panel>
      <Panel title={td.pairings}>
        <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-3">
          {d.rounds.map((r) => (
            <section key={r.number} className="border-t border-line px-5 py-4">
              <h3 className={cn('mb-2 text-sm font-medium', r.number === d.currentRound ? 'text-accent' : 'text-muted')}>
                {roundName(t, 'ROUND_ROBIN', r.number, d.totalRounds)}
                {r.number === d.currentRound && ` ${d.summary.mode === 'ONLINE' ? td.nowPlaying : td.upNext}`}
              </h3>
              <ul className="flex flex-col gap-1.5">
                {r.matches.map((m) => (
                  <PairingLine key={m.id} match={m} online={d.summary.mode === 'ONLINE'} />
                ))}
              </ul>
            </section>
          ))}
        </div>
      </Panel>
    </>
  )
}

/** Swiss: the table (points, then Buchholz) and the rounds so far; the next round is paired when one ends. */
function SwissView({ detail: d }: { detail: TournamentDetail }) {
  const { t, f } = useI18n()
  const td = t.tournamentDetail
  const played = d.rounds.length
  const finished = d.summary.status === 'COMPLETED'
  return (
    <>
      <Panel title={td.standings}>
        <p className="max-w-[65ch] px-5 text-sm text-muted">
          {finished ? td.swissDone(played) : td.swissProgress(played, d.totalRounds)} {td.swissRule}
        </p>
        <div className="overflow-x-auto pb-2">
          <table className="mt-2 w-full text-[0.9375rem]">
            <caption className="sr-only">{td.standings}</caption>
            <thead>
              <tr className="text-left text-[0.8125rem] text-muted">
                <th scope="col" className="w-9 px-3 py-2 font-medium sm:w-12 sm:px-5">#</th>
                <th scope="col" className="py-2 font-medium">{td.player}</th>
                <th scope="col" className="px-3 py-2 text-right font-medium">{td.points}</th>
                <th scope="col" className="hidden px-3 py-2 text-right font-medium whitespace-nowrap sm:table-cell">{t.leaderboard.wdl}</th>
                <th scope="col" aria-label={td.buchholz} className="px-3 py-2 text-right font-medium sm:px-5" title={td.buchholzHint}>
                  {/* Phones: the full word takes the room the names need */}
                  <span className="sm:hidden">{td.buchholzShort}</span>
                  <span className="hidden sm:inline">{td.buchholz}</span>
                </th>
              </tr>
            </thead>
            <tbody>
              {(d.standings ?? []).map((s) => (
                <tr key={s.player.id} className="border-t border-line">
                  <td className={cn('px-3 py-2.5 font-display font-semibold tabular-nums sm:px-5', s.rank === 1 ? 'text-gold' : 'text-faint')}>{s.rank}</td>
                  <td className="w-full max-w-0 py-2.5">
                    <Link to={`/players/${s.player.username}`} className="flex min-w-[8rem] items-center gap-2.5 hover:text-accent">
                      <Avatar name={s.player.realName} seed={s.player.username} size="sm" />
                      <PlayerName name={s.player.realName} fit="clamp" nickname="hide" />
                      {s.withdrawn && <span className="shrink-0 text-[0.75rem] text-faint">{td.withdrewMark}</span>}
                    </Link>
                  </td>
                  <td className="px-3 py-2.5 text-right font-medium tabular-nums">{f.decimal1(s.points).replace(/[.,]0$/, '')}</td>
                  <td className="hidden px-3 py-2.5 text-right text-muted tabular-nums whitespace-nowrap sm:table-cell">
                    {s.wins} / {s.draws} / {s.losses}
                    {s.byes > 0 && <span className="ml-1.5 text-faint">{td.byes(s.byes)}</span>}
                  </td>
                  <td className="px-3 py-2.5 text-right text-muted tabular-nums sm:px-5">{f.decimal1(s.buchholz ?? 0).replace(/[.,]0$/, '')}</td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      </Panel>
      <Panel title={td.pairings}>
        <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-3">
          {[...d.rounds].reverse().map((r) => (
            <section key={r.number} className="border-t border-line px-5 py-4">
              <h3 className={cn('mb-2 text-sm font-medium', r.number === d.currentRound ? 'text-accent' : 'text-muted')}>
                {roundName(t, 'SWISS', r.number, d.totalRounds)}
                {r.number === d.currentRound && ` ${d.summary.mode === 'ONLINE' ? td.nowPlaying : td.upNext}`}
              </h3>
              <ul className="flex flex-col gap-1.5">
                {r.matches.map((m) =>
                  m.status === 'BYE' && m.white ? (
                    <li key={m.id} className="text-center text-[0.9375rem] text-muted [overflow-wrap:anywhere]">
                      {td.bye(plainName(m.white.realName))}
                    </li>
                  ) : (
                    <PairingLine key={m.id} match={m} online={d.summary.mode === 'ONLINE'} />
                  ),
                )}
              </ul>
            </section>
          ))}
        </div>
      </Panel>
    </>
  )
}

/** {@code online}: nothing to log, the server records the game. */
function PairingLine({ match: m, online }: { match: Match; online: boolean }) {
  const { me } = useAuth()
  const { t } = useI18n()
  if (!m.white || !m.black) return null
  const mine = m.white.id === me!.id || m.black.id === me!.id
  const live = m.online?.status === 'ACTIVE'
  return (
    <li className="grid grid-cols-[minmax(0,1fr)_4.5rem_minmax(0,1fr)] items-center gap-2 text-[0.9375rem]">
      <PlayerName name={m.white.realName} fit="clamp" nickname="hide" className={cn('text-right', m.result === 'WHITE_WIN' && 'font-semibold')} />
      <span className="text-center">
        {m.forfeit ? (
          <span className="flex flex-col items-center leading-tight" title={m.forfeit === 'BOTH' ? t.tournamentDetail.neitherShowed : undefined}>
            {m.result ? <ResultMark result={m.result} /> : <span className="font-medium tabular-nums">0–0</span>}
            <span className="text-[0.75rem] text-faint">{t.tournamentDetail.forfeitShort}</span>
          </span>
        ) : m.result ? (
          <ResultMark result={m.result} />
        ) : live ? (
          <Link to={`/play/${m.online!.id}`} className="text-[0.8125rem] font-medium text-win hover:underline">
            {t.tournamentDetail.playing}
          </Link>
        ) : m.online || m.onlineGameId !== null ? (
          <span className="text-faint">–</span>
        ) : m.openGameId ? (
          <Link to={`/games/${m.openGameId}`} className="text-[0.8125rem] text-gold hover:underline">
            {t.tournamentDetail.waiting}
          </Link>
        ) : mine && m.status === 'READY' && !online ? (
          <Link to={`/log?match=${m.id}`} className="text-[0.8125rem] font-medium text-accent hover:underline">
            {t.tournamentDetail.log}
          </Link>
        ) : (
          <span className="text-faint">–</span>
        )}
      </span>
      <PlayerName name={m.black.realName} fit="clamp" nickname="hide" className={cn(m.result === 'BLACK_WIN' && 'font-semibold')} />
    </li>
  )
}
