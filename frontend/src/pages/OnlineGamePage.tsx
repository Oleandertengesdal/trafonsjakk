import { Chess } from 'chess.js'
import { lazy, Suspense, useCallback, useEffect, useEffectEvent, useLayoutEffect, useMemo, useRef, useState } from 'react'
import { Link, useNavigate, useParams } from 'react-router'
import { useQuery, useQueryClient } from '@tanstack/react-query'
import { ChevronFirst, ChevronLast, ChevronLeft, ChevronRight, Flag, Handshake, Loader2, RotateCcw, Telescope, Trophy, Volume2, VolumeX, X } from 'lucide-react'
import { tournamentGameLabel } from '../i18n/rounds'
import { ApiError } from '../api/client'
import { gamesApi, onlineApi } from '../api/endpoints'
import { LOBBY_KEY, syncLobby } from '../api/lobbyCache'
import { setTitlePrefix } from '../lib/documentTitle'
import { useNow } from '../lib/useNow'
import { invalidateResults } from '../api/queryClient'
import type { ChatMessage, Colour, OnlineGame, PlayerRef } from '../api/types'
import { Avatar } from '../components/chess/Avatar'
import { GameComments } from '../components/chess/GameComments'
import { KudosButton } from '../components/chess/KudosButton'
import { MoveList } from '../components/chess/MoveList'
import { ExploreBoard } from '../components/play/ExploreBoard'
import { GameChat } from '../components/play/GameChat'
import { GameEndDialog } from '../components/play/GameEndDialog'
import { Rating } from '../components/chess/PlayerLink'
import { RatingDelta } from '../components/chess/ResultMark'
import { PageHeader } from '../components/layout/PageHeader'
import { Button, ButtonLink } from '../components/ui/Button'
import { Dialog } from '../components/ui/Dialog'
import { Panel } from '../components/ui/Panel'
import { Skeleton } from '../components/ui/Skeleton'
import { useToast } from '../components/ui/Toast'
import { useWakeLock } from '../hooks/useWakeLock'
import { useI18n } from '../i18n/I18nProvider'
import { useErrorText } from '../i18n/useErrorText'
import { cn } from '../lib/cn'
import { material, moveSound, type Material } from '../chess/material'
import { moveSquares, parseMoves, positionAfter } from '../chess/moves'
import { legalPremove, MAX_PREMOVES, premovePosition, type Premove } from '../chess/premove'
import { formatClock, isLow, remainingMs } from '../lib/onlineClock'
import { playCapture, playCheck, playEnd, playLowTime, playMove, setSoundOn, soundOn, unlockSound } from '../lib/sounds'
import { NotFoundPage } from './NotFoundPage'
import { PlayerName } from '../components/chess/PlayerName'
import { plainName } from '../lib/names'
import { usePageTitle } from '../lib/usePageTitle'
import { BackLink } from '../components/feedback/BackLink'
import { BoardSkeleton, queryFallback } from '../components/feedback/PageState'

const PlayBoard = lazy(() => import('../components/chess/PlayBoard'))
const CapturedPieces = lazy(() => import('../components/play/CapturedPieces'))
const GameViewer = lazy(() => import('../components/chess/GameViewer'))

/** A game as fetched, with when the answer arrived: the page counts the clock down from there. */
type Received = OnlineGame & { receivedAt: number }

const stamp = (g: OnlineGame): Received => ({ ...g, receivedAt: Date.now() })

const NO_PREMOVES: Premove[] = []
/** How long the last position stands alone before the result comes up over it. */
const END_PAUSE_MS = 700

/** Typing in a field (the chat) mustn't move through the game. */
function typing(e: KeyboardEvent) {
  const el = e.target as HTMLElement | null
  return !!el && (el.tagName === 'INPUT' || el.tagName === 'TEXTAREA' || el.isContentEditable)
}

/** After the game the players keep talking for a while ("gg"): the page keeps listening this long. */
const CHAT_AFTER_GAME_MS = 30 * 60_000

/**
 * How often to ask the server. An unchanged game costs one tiny request (the server answers 204), so a
 * player waiting for a clock game move asks twice a second: the move shows up at once.
 */
function pollEvery(g: OnlineGame | undefined): number | false {
  if (!g) return false
  if (g.status !== 'ACTIVE') {
    const recent = g.endedAt !== null && Date.now() - Date.parse(g.endedAt) < CHAT_AFTER_GAME_MS
    return g.myColour && recent ? 5_000 : false
  }
  if (g.timeControl.kind === 'DAILY') return 15_000
  if (!g.myColour) return 1_500
  return g.turn === g.myColour ? 1_500 : 500
}

/**
 * An online game. The players move on the board (the server checks each move and keeps the clock);
 * anyone else watches. Nobody gets an engine while it's being played.
 */
export function OnlineGamePage() {
  const id = Number(useParams().id)
  const qc = useQueryClient()
  const q = useQuery({
    queryKey: ['online', id],
    queryFn: async () => {
      const had = qc.getQueryData<Received>(['online', id])
      const res = await onlineApi.get(id, had?.version)
      // A slow poll mustn't undo a newer answer we already have (our own move, say)
      const cached = qc.getQueryData<Received>(['online', id]) ?? had
      if (!res) return cached! // nothing changed since what we have
      const fresh = stamp(res)
      return cached && cached.version > fresh.version ? cached : fresh
    },
    refetchInterval: (query) => pollEvery(query.state.data),
    // A clock game goes on while you look at another tab: the sound and the tab title tell you it's your move
    refetchIntervalInBackground: true,
  })
  const g = q.data
  useWakeLock(!!g && g.status === 'ACTIVE' && g.myColour !== null && g.timeControl.kind === 'LIVE')
  const vs = useI18n().t.common.vs
  usePageTitle(g ? `${plainName(g.white.realName)} ${vs} ${plainName(g.black.realName)}` : null)

  const state = queryFallback(q, { skeleton: <BoardSkeleton />, notFound: <NotFoundPage what="online" /> })
  if (state || !g) return state
  return <Game game={g} offline={q.isRefetchError} />
}

function Game({ game: g, offline }: { game: Received; offline: boolean }) {
  const { t } = useI18n()
  const p = t.play
  const v = t.viewer
  const qc = useQueryClient()
  const toast = useToast()
  const errorText = useErrorText()
  const navigate = useNavigate()
  const [pending, setPending] = useState<{ fen: string; uci: string; ply: number } | null>(null)
  // Which action is on its way, so that button shows it and the others wait
  const [doing, setDoing] = useState<string | null>(null)
  const busy = doing !== null
  const setBusy = (on: boolean) => setDoing(on ? 'other' : null)
  const [confirmResign, setConfirmResign] = useState(false)
  const [exploring, setExploring] = useState(false)

  const active = g.status === 'ACTIVE'
  // A game of yours that ends while you look: the board stays, with the result over it, until you go on to
  // the review. Opened later, it is the review straight away.
  const [endSeen, setEndSeen] = useState(!active)
  const [endOpen, setEndOpen] = useState(false)
  const ending = !active && !endSeen && g.myColour !== null && g.result !== null
  useEffect(() => {
    if (!ending) return
    const timer = window.setTimeout(() => setEndOpen(true), END_PAUSE_MS)
    return () => window.clearTimeout(timer)
  }, [ending])
  const review = useCallback(() => {
    setEndOpen(false)
    setEndSeen(true)
  }, [])
  // The review starts at its top, wherever on the page you were when the game ended
  const over = !active && !ending
  const wasOver = useRef(over)
  useLayoutEffect(() => {
    if (over && !wasOver.current) window.scrollTo(0, 0)
    wasOver.current = over
  }, [over])
  const live = g.timeControl.kind === 'LIVE'
  const mine = g.myColour
  const opponentColour: Colour = mine === 'BLACK' ? 'WHITE' : 'BLACK'
  const bottom: Colour = mine ?? 'WHITE'
  const top: Colour = bottom === 'WHITE' ? 'BLACK' : 'WHITE'
  const player = (c: Colour): PlayerRef => (c === 'WHITE' ? g.white : g.black)
  // The move we sent, shown until the game we have includes it. Not cleared when the answer comes: that
  // would, for a moment, show the old position as ours to move again (the answer lands a tick later).
  const shownPending = pending && g.plies <= pending.ply && active ? pending : null
  const myTurn = active && mine !== null && g.turn === mine && shownPending === null
  const now = useNow(active && live && g.clock.running, 100)
  const [sound, setSound] = useState(soundOn)
  const [premoves, setPremoves] = useState<Premove[]>([])

  // When the position last changed, by this phone's clock: the server is told how long we really thought
  const turnShownAt = useRef(0)
  useEffect(() => {
    turnShownAt.current = Date.now()
  }, [g.plies])

  const publish = useCallback((res: OnlineGame) => qc.setQueryData(['online', g.id], stamp(res)), [qc, g.id])

  // Home, Play and the badge on Play read the lobby: tell it whose move it is now, not in 30 s
  useEffect(() => syncLobby(qc, g), [qc, g])

  const onEnded = useCallback(
    (res: OnlineGame) => {
      if (res.status !== 'ACTIVE' && res.gameId) void invalidateResults()
    },
    [],
  )

  async function onMove(uci: string, fenAfter: string) {
    const ply = g.plies
    setPending({ fen: fenAfter, uci, ply })
    try {
      const res = await onlineApi.move(g.id, uci, ply, Math.max(0, Date.now() - turnShownAt.current))
      publish(res)
      onEnded(res)
    } catch (e) {
      // Out of date, too late, or the connection dropped: show what the server has. Premoves lined
      // up after this move no longer fit.
      setPremoves([])
      setPending(null)
      if (!(e instanceof ApiError && e.code === 'online.game_over')) toast(errorText(e), 'error')
      void qc.invalidateQueries({ queryKey: ['online', g.id] })
    }
  }

  async function say(text: string) {
    try {
      publish(await onlineApi.chat(g.id, text))
    } catch (e) {
      toast(errorText(e), 'error')
      throw e
    }
  }

  async function act(call: () => Promise<OnlineGame>, what = 'other') {
    setDoing(what)
    try {
      const res = await call()
      publish(res)
      onEnded(res)
    } catch (e) {
      toast(errorText(e), 'error')
      void qc.invalidateQueries({ queryKey: ['online', g.id] })
    } finally {
      setBusy(false)
      setConfirmResign(false)
    }
  }

  async function rematch() {
    setBusy(true)
    try {
      await onlineApi.rematch(g.id)
      toast(p.rematchSent)
      void qc.invalidateQueries({ queryKey: LOBBY_KEY })
      navigate('/play')
    } catch (e) {
      toast(errorText(e), 'error')
    } finally {
      setBusy(false)
    }
  }

  // A message from the opponent: on a phone the chat is below the board, so it pops up as well
  const lastMessage = g.chat.at(-1)
  const seenMessage = useRef(lastMessage?.id ?? 0)
  const popUp = useEffectEvent((m: ChatMessage) => {
    const wide = window.matchMedia?.('(min-width: 1024px)').matches ?? true
    if (!wide && mine !== null && m.authorId !== player(mine).id) toast(`${plainName(player(opponentColour).realName)}: ${m.text}`)
  })
  useEffect(() => {
    if (!lastMessage || lastMessage.id <= seenMessage.current) return
    seenMessage.current = lastMessage.id
    popUp(lastMessage)
  }, [lastMessage])

  const clockMs = (c: Colour) => remainingMs(g.clock, c, g.receivedAt, now)

  // ---- while playing a clock game: sounds, the tab title, premoves ----

  // Browsers only allow sound after a tap, so every tap (re)enables it
  useEffect(() => {
    const unlock = () => unlockSound()
    window.addEventListener('pointerdown', unlock)
    window.addEventListener('keydown', unlock)
    return () => {
      window.removeEventListener('pointerdown', unlock)
      window.removeEventListener('keydown', unlock)
    }
  }, [])

  // A move, yours or theirs: a sound, so you can look away from the board and still hear a capture or a check.
  // Yours sounds as you make it, not when the server has it.
  const makeSound = useEffectEvent((before: string, after: string) => {
    if (!live || mine === null || !sound) return
    const kind = moveSound(before, after, inCheck(after))
    if (kind === 'check') playCheck()
    else if (kind === 'capture') playCapture()
    else playMove()
  })
  const lastPlies = useRef<number | null>(null)
  const lastFen = useRef(g.fen)
  useEffect(() => {
    const before = lastPlies.current
    const fenBefore = lastFen.current
    lastPlies.current = g.plies
    lastFen.current = g.fen
    if (before === null || g.plies <= before) return
    const mover: Colour = g.plies % 2 === 1 ? 'WHITE' : 'BLACK'
    if (mover !== mine) makeSound(fenBefore, g.fen)
  }, [g.plies, g.fen, mine])
  const heard = useRef<string | null>(null)
  useEffect(() => {
    if (!pending || heard.current === `${pending.ply}${pending.uci}`) return
    heard.current = `${pending.ply}${pending.uci}`
    makeSound(g.fen, pending.fen)
  }, [pending, g.fen])
  const soundEnd = useEffectEvent(() => {
    if (live && sound) playEnd(g.result === 'DRAW' ? 'drawn' : g.result === (mine === 'WHITE' ? 'WHITE_WIN' : 'BLACK_WIN') ? 'won' : 'lost')
  })
  useEffect(() => {
    if (endOpen) soundEnd()
  }, [endOpen])

  // Under ten seconds: warn once (again only if the increment lifts you back over ten)
  const myMs = mine !== null ? clockMs(mine) : Infinity
  const warned = useRef(false)
  useEffect(() => {
    if (!live || !active || mine === null || g.turn !== mine || g.clock.firstMoveBy !== null) return
    if (myMs >= 10_000) {
      warned.current = false
    } else if (!warned.current) {
      warned.current = true
      if (sound) playLowTime()
    }
  }, [myMs, live, active, mine, g.turn, g.clock.firstMoveBy, sound])

  // Your move: say so in the tab, for when the page is in the background
  useEffect(() => {
    if (!active || mine === null || g.turn !== mine) return
    setTitlePrefix(p.yourMove)
    return () => setTitlePrefix(null)
  }, [active, mine, g.turn, p.yourMove])

  // Premoves: lined up while the opponent thinks (also while our own move is on its way), shown on the
  // board as if played, and played one per turn. One that's no longer legal drops the rest too.
  const premovable = active && live && mine !== null && (g.turn !== mine || shownPending !== null) ? mine : null
  const shownPremoves = premovable ? premoves : NO_PREMOVES
  const boardBase = shownPending?.fen ?? g.fen
  const boardFen = useMemo(() => premovePosition(boardBase, shownPremoves), [boardBase, shownPremoves])
  const addPremove = (from: string, to: string) => {
    if (premoves.length >= MAX_PREMOVES) return false
    setPremoves([...premoves, { from, to }])
    return true
  }
  const cancelPremoves = useCallback(() => setPremoves([]), [])
  // The board's handlers stay the same function: in a clock game this page draws itself ten times a second
  // (the clocks), and the board, all 64 squares of it, would be drawn again every time, while you drag too
  const latest = useRef({ onMove, addPremove })
  useLayoutEffect(() => {
    latest.current = { onMove, addPremove }
  })
  const boardMove = useCallback((uci: string, fen: string) => void latest.current.onMove(uci, fen), [])
  const boardPremove = useCallback((from: string, to: string) => latest.current.addPremove(from, to), [])
  const playPremove = useEffectEvent(() => {
    if (!myTurn || premoves.length === 0) return
    const [next, ...rest] = premoves
    const move = legalPremove(g.fen, next.from, next.to)
    setPremoves(move ? rest : [])
    if (move) void onMove(move.uci, move.fenAfter)
  })
  useEffect(() => {
    // Right after this render (a callback, so the board's own update doesn't cascade from the effect)
    const timer = window.setTimeout(playPremove, 0)
    return () => window.clearTimeout(timer)
  }, [g.plies, myTurn])
  // ---- looking back at earlier positions while the game goes on ----
  const sans = useMemo(() => parseMoves(g.moves ?? '').sans, [g.moves])
  const [lookingAt, setLookingAt] = useState<{ ply: number; plies: number } | null>(null)
  // The next move brings you back to the game: nobody should lose on time looking at an old position
  const shownPly = lookingAt && lookingAt.plies === g.plies && shownPending === null ? lookingAt.ply : null
  const old = useMemo(() => {
    if (shownPly === null) return null
    const squares = shownPly > 0 ? moveSquares(sans)[shownPly - 1] : null
    return { fen: positionAfter(sans, shownPly), last: squares ? squares.from + squares.to : null }
  }, [sans, shownPly])
  const at = shownPly ?? sans.length
  const lookAt = useCallback(
    (ply: number) => {
      const to = Math.max(0, ply)
      setPremoves([])
      setLookingAt(to >= sans.length ? null : { ply: to, plies: g.plies })
    },
    [sans.length, g.plies],
  )
  const canStep = !over && !exploring && sans.length > 0
  useEffect(() => {
    if (!canStep) return
    const onKey = (e: KeyboardEvent) => {
      if (typing(e) || e.altKey || e.ctrlKey || e.metaKey || document.querySelector('dialog[open]')) return
      const to = { ArrowLeft: at - 1, ArrowRight: at + 1, Home: 0, End: sans.length }[e.key]
      if (to === undefined) return
      e.preventDefault()
      lookAt(to)
    }
    window.addEventListener('keydown', onKey)
    return () => window.removeEventListener('keydown', onKey)
  }, [canStep, at, sans.length, lookAt])
  const taken = useMemo(() => material(old?.fen ?? boardBase), [old, boardBase])

  const drawFromOpponent = mine !== null && g.drawOfferBy === player(opponentColour).id
  const drawFromMe = mine !== null && g.drawOfferBy === player(mine).id
  const chat = mine !== null && <GameChatPanel game={g} mine={mine} onSend={say} />

  // A tournament game belongs to its tournament: the way back goes there, and the page says which round it is
  const tournament = g.tournament
  const back = tournament ? { to: `/tournaments/${tournament.id}`, label: tournament.name } : { to: '/play', label: t.nav.play }
  const summary = g.timeControl.kind === 'DAILY' ? p.dailySummary(g.timeControl.daysPerMove, g.rated) : p.challengeSummary(g.timeControl.label, g.rated)
  const header = (
    <>
      <BackLink to={back.to} className="mb-3">{back.label}</BackLink>
      {tournament && <TournamentTag game={g} />}
      <PageHeader
        title={
          <>
            <PlayerName name={g.white.realName} nickname="hide" /> <span className="font-normal text-muted">{p.vs}</span> <PlayerName name={g.black.realName} nickname="hide" />
          </>
        }
        description={summary}
      />
    </>
  )

  // ---- the game is over: the page becomes its review ----
  if (over) {
    return (
      <div className="flex flex-col gap-6">
        {header}
        <Panel>
          <div className="flex flex-col gap-4 p-5 sm:flex-row sm:items-start sm:justify-between">
            <Result game={g} />
            <div className="flex shrink-0 flex-wrap gap-2 sm:justify-end">
              {mine !== null && !tournament && (
                <Button onClick={() => void rematch()} loading={busy}>
                  <RotateCcw aria-hidden className="size-4" />
                  {p.rematch}
                </Button>
              )}
              {tournament ? (
                <ButtonLink to={`/tournaments/${tournament.id}`}>
                  <Trophy aria-hidden className="size-4" />
                  {p.backToTournament}
                </ButtonLink>
              ) : (
                <ButtonLink to="/play" variant="secondary">
                  {p.back}
                </ButtonLink>
              )}
              {g.gameId && (
                <ButtonLink to={`/games/${g.gameId}`} variant="ghost">
                  {p.openGame}
                </ButtonLink>
              )}
            </div>
          </div>
        </Panel>

        {g.moves && (
          <Panel title={p.review} action={<span className="text-[0.8125rem] text-muted">{p.reviewHint}</span>}>
            <div className="px-5 pt-2 pb-5">
              <Suspense fallback={<Skeleton className="aspect-square w-full max-w-[26rem]" />}>
                <GameViewer
                  key={g.moves}
                  gameId={g.gameId ?? undefined}
                  moves={g.moves}
                  orientation={mine === 'BLACK' ? 'black' : 'white'}
                  whiteName={g.white.realName}
                  blackName={g.black.realName}
                  whiteSeed={g.white.username}
                  blackSeed={g.black.username}
                />
              </Suspense>
            </div>
          </Panel>
        )}

        {(chat || g.gameId) && (
          <div className="grid grid-cols-1 items-start gap-6 lg:grid-cols-2">
            {chat}
            {g.gameId && <AfterGameSocial gameId={g.gameId} />}
          </div>
        )}
      </div>
    )
  }

  // ---- being played ----
  return (
    <div className="flex flex-col gap-6">
      {/* The board comes first: just a line above it, so your own clock fits on the screen too */}
      <div className="-mt-2 -mb-3 flex items-center justify-between gap-1 lg:gap-3">
        <BackLink to={back.to} compact>{back.label}</BackLink>
        <div className="flex min-w-0 flex-1 flex-col lg:flex-row lg:items-baseline lg:gap-4">
          <h1 className="font-display text-[1.0625rem] leading-snug font-semibold text-balance lg:text-2xl">
            <PlayerName name={g.white.realName} nickname="hide" /> <span className="font-normal text-muted">{p.vs}</span> <PlayerName name={g.black.realName} nickname="hide" />
          </h1>
          {tournament && <TournamentTag game={g} compact />}
        </div>
        <span className="shrink-0 text-sm text-muted">
          <span className="lg:hidden">{g.timeControl.kind === 'DAILY' ? p.days(g.timeControl.daysPerMove) : g.timeControl.label}</span>
          <span className="hidden lg:inline">{summary}</span>
        </span>
      </div>

      <div className="grid grid-cols-1 items-start gap-6 lg:grid-cols-[minmax(0,clamp(20rem,calc(100dvh-16rem),36rem))_minmax(0,1fr)]">
        <div className="flex flex-col gap-2">
          <PlayerBar player={player(top)} colour={top} ms={clockMs(top)} game={g} material={taken} />
          {exploring ? (
            <ExploreBoard gameId={g.id} fen={g.fen} plies={g.plies} orientation={bottom} onClose={() => setExploring(false)} />
          ) : (
            <Suspense fallback={<Skeleton className="aspect-square w-full" />}>
              <PlayBoard
                fen={old?.fen ?? boardFen}
                orientation={bottom}
                movable={myTurn && !old ? mine : null}
                lastMove={old ? old.last : (shownPending?.uci ?? g.lastMove)}
                onMove={boardMove}
                premovable={old ? null : premovable}
                premoves={old ? NO_PREMOVES : shownPremoves}
                onPremove={boardPremove}
                onCancelPremove={cancelPremoves}
              />
            </Suspense>
          )}
          <PlayerBar player={player(bottom)} colour={bottom} ms={clockMs(bottom)} game={g} material={taken} />
          {!exploring && (sans.length > 0 || (!live && active)) && (
            <div className="flex flex-wrap items-center gap-1">
              {sans.length > 0 && (
                <>
                  <Button variant="secondary" size="sm" aria-label={v.start} title={v.start} aria-keyshortcuts="Home" disabled={at === 0} onClick={() => lookAt(0)}>
                    <ChevronFirst aria-hidden className="size-4.5" />
                  </Button>
                  <Button variant="secondary" size="sm" aria-label={v.prev} title={v.prev} aria-keyshortcuts="ArrowLeft" disabled={at === 0} onClick={() => lookAt(at - 1)}>
                    <ChevronLeft aria-hidden className="size-4.5" />
                  </Button>
                  <Button variant="secondary" size="sm" aria-label={v.next} title={v.next} aria-keyshortcuts="ArrowRight" disabled={old === null} onClick={() => lookAt(at + 1)}>
                    <ChevronRight aria-hidden className="size-4.5" />
                  </Button>
                  <Button variant={old ? 'primary' : 'secondary'} size="sm" aria-label={p.toNow} title={p.toNow} aria-keyshortcuts="End" disabled={old === null} onClick={() => lookAt(sans.length)}>
                    <ChevronLast aria-hidden className="size-4.5" />
                    {old && p.toNow}
                  </Button>
                </>
              )}
              {!live && active && (
                // Daily games: try out lines for both sides, as on chess.com (no engine, nothing is sent)
                <Button variant="secondary" size="sm" className="ml-auto" onClick={() => setExploring(true)}>
                  <Telescope aria-hidden className="size-4" />
                  {p.explore}
                </Button>
              )}
            </div>
          )}
          <p role="status" className="sr-only">{old ? p.lookingBack : ''}</p>
          {offline && (
            <p role="status" className="flex items-center gap-2 text-sm text-muted">
              <Loader2 aria-hidden className="size-4 motion-safe:animate-spin" /> {p.connection}
            </p>
          )}
        </div>

        <div className="flex flex-col gap-6">
          <Panel>
            <div className="flex flex-col gap-4 p-5">
              {ending ? <Result game={g} /> : <Status game={g} now={now} myTurn={myTurn} waiting={shownPending !== null} />}
              {shownPremoves.length > 0 && <p className="text-[0.9375rem] text-muted">{p.premovesSet(shownPremoves.length)}</p>}
              {active && g.stakes && <Stakes stakes={g.stakes} />}

              {drawFromOpponent && (
                <div className="flex flex-wrap items-center gap-3 rounded-control bg-accent-soft px-3 py-2.5">
                  <span className="min-w-0 text-[0.9375rem] [overflow-wrap:anywhere]">{p.drawOfferedToYou(plainName(player(opponentColour).realName))}</span>
                  <span className="ml-auto flex gap-2">
                    <Button size="sm" onClick={() => void act(() => onlineApi.acceptDraw(g.id), 'acceptDraw')} disabled={busy} loading={doing === 'acceptDraw'}>
                      {p.acceptDraw}
                    </Button>
                    <Button size="sm" variant="secondary" onClick={() => void act(() => onlineApi.declineDraw(g.id), 'declineDraw')} disabled={busy} loading={doing === 'declineDraw'}>
                      {p.declineDraw}
                    </Button>
                  </span>
                </div>
              )}
              {drawFromMe && <p className="text-sm text-muted">{p.drawOffered}</p>}

              {active && mine !== null && (
                <div className="flex flex-wrap gap-2">
                  {g.canAbort ? (
                    <Button variant="secondary" size="sm" onClick={() => void act(() => onlineApi.abort(g.id), 'abort')} disabled={busy} loading={doing === 'abort'}>
                      <X aria-hidden className="size-4" />
                      {p.abort}
                    </Button>
                  ) : (
                    <>
                      {/* A tournament game: no draw before both have moved (the server refuses it too) */}
                      {!(g.tournament && g.plies < 2) && !drawFromOpponent && (
                        <Button variant="secondary" size="sm" onClick={() => void act(() => onlineApi.offerDraw(g.id), 'offerDraw')} disabled={busy || drawFromMe} loading={doing === 'offerDraw'}>
                          <Handshake aria-hidden className="size-4" />
                          {p.offerDraw}
                        </Button>
                      )}
                      <Button variant="ghost" size="sm" onClick={() => setConfirmResign(true)} disabled={busy}>
                        <Flag aria-hidden className="size-4" />
                        {p.resign}
                      </Button>
                    </>
                  )}
                  {live && (
                    <Button
                      variant="ghost"
                      size="sm"
                      className="ml-auto"
                      aria-label={sound ? p.soundOff : p.soundOn}
                      title={sound ? p.soundOff : p.soundOn}
                      onClick={() => {
                        setSoundOn(!sound)
                        setSound(!sound)
                      }}
                    >
                      {sound ? <Volume2 aria-hidden className="size-4" /> : <VolumeX aria-hidden className="size-4" />}
                    </Button>
                  )}
                </div>
              )}
              {g.canAbort && <p className="text-sm text-faint">{p.abortHint}</p>}
            </div>
          </Panel>

          <Panel title={t.moves.list}>
            <div className="px-5 pt-1 pb-5">
              {sans.length === 0 ? <p className="text-sm text-muted">{t.moves.none}</p> : <MoveList sans={sans} ply={at} review={null} onSelect={lookAt} />}
            </div>
          </Panel>

          {chat}

          <p className="text-sm text-faint">{mine === null ? p.spectating : p.fairPlay}</p>
        </div>
      </div>

      {ending && mine !== null && <GameEndDialog game={g} mine={mine} open={endOpen} busy={busy} onRematch={() => void rematch()} onReview={review} />}

      <Dialog open={confirmResign} onClose={() => !busy && setConfirmResign(false)} title={p.resignConfirm}>
        <p className="text-[0.9375rem]">{p.resignBody}</p>
        <div className="mt-6 flex justify-end gap-2">
          <Button variant="secondary" onClick={() => setConfirmResign(false)} disabled={busy}>
            {t.live.cancel}
          </Button>
          <Button variant="danger" loading={busy} onClick={() => void act(() => onlineApi.resign(g.id))}>
            {p.resign}
          </Button>
        </div>
      </Dialog>
    </div>
  )
}

/** "Julecupen · Runde 2", linking back to the tournament. */
function TournamentTag({ game: g, compact = false }: { game: Received; compact?: boolean }) {
  const { t } = useI18n()
  const ref = g.tournament!
  return (
    <Link
      to={`/tournaments/${ref.id}`}
      className={cn(
        'inline-flex max-w-full items-center gap-1.5 font-medium text-muted hover:text-accent',
        compact ? 'text-[0.8125rem]' : 'mb-2 text-[0.875rem]',
      )}
    >
      <Trophy aria-hidden className={compact ? 'size-3.5 shrink-0' : 'size-4 shrink-0'} />
      <span className="truncate">{tournamentGameLabel(t, ref)}</span>
    </Link>
  )
}

function GameChatPanel({ game: g, mine, onSend }: { game: Received; mine: Colour; onSend: (text: string) => Promise<void> }) {
  const p = useI18n().t.play
  return (
    <Panel title={p.chat}>
      <GameChat
        messages={g.chat}
        me={mine === 'WHITE' ? g.white : g.black}
        opponent={mine === 'WHITE' ? g.black : g.white}
        onSend={onSend}
      />
    </Panel>
  )
}

/** After a rated game: the comments and kudos of the game it became, right here. */
function AfterGameSocial({ gameId }: { gameId: number }) {
  const { t } = useI18n()
  const q = useQuery({ queryKey: ['games', 'detail', gameId], queryFn: () => gamesApi.get(gameId) })
  if (!q.data) return q.isPending ? <Skeleton className="h-40 w-full rounded-panel" /> : null
  const game = q.data
  return (
    <Panel
      id="comments"
      title={game.commentCount > 0 ? `${t.social.comments} (${game.commentCount})` : t.social.comments}
      action={<KudosButton game={game} />}
    >
      <GameComments game={game} />
    </Panel>
  )
}

function signed(n: number) {
  return n > 0 ? `+${n}` : n < 0 ? `−${-n}` : '±0'
}

/** What a rated game is worth: the change to your online rating with each result. */
function Stakes({ stakes }: { stakes: NonNullable<OnlineGame['stakes']> }) {
  const p = useI18n().t.play
  const items = [
    [p.stakesWin, stakes.win, 'text-win'],
    [p.stakesDraw, stakes.draw, 'text-muted'],
    [p.stakesLoss, stakes.loss, 'text-loss'],
  ] as const
  return (
    <ul aria-label={p.stakes} title={p.stakesHint} className="grid grid-cols-3 overflow-hidden rounded-control border border-line text-center">
      {items.map(([label, n, tone]) => (
        <li key={label} className="flex flex-col border-line px-2 py-1.5 not-first:border-l">
          <span className="text-[0.75rem] text-muted">{label}</span>
          <span className={cn('font-display text-lg font-semibold tabular-nums', tone)}>{signed(n)}</span>
        </li>
      ))}
    </ul>
  )
}

function inCheck(fen: string): boolean {
  try {
    return new Chess(fen).inCheck()
  } catch {
    return false
  }
}

function PlayerBar({ player, colour, ms, game, material: taken }: { player: PlayerRef; colour: Colour; ms: number; game: Received; material: Material }) {
  const p = useI18n().t.play
  const toMove = game.status === 'ACTIVE' && game.turn === colour
  const live = game.timeControl.kind === 'LIVE'
  const low = live && toMove && isLow(ms, game.timeControl.initialSeconds)
  return (
    <div className={cn('flex items-center gap-3 rounded-control border px-3 py-2', toMove ? 'border-faint/70 bg-surface' : 'border-line bg-raised/40')}>
      <Avatar name={player.realName} seed={player.username} size="sm" />
      <span className="min-w-0 flex-1">
        {/* One line next to the clock, so the bar keeps its height through the game */}
        <PlayerName name={player.realName} fit="line" nickname="hide" className="font-medium" />
        <span className="flex h-5 items-center gap-2 text-[0.8125rem] text-muted">
          <Rating value={player.rating} provisional={player.provisional} />
          <Suspense fallback={null}>
            <CapturedPieces material={taken} colour={colour} />
          </Suspense>
        </span>
      </span>
      {live && (
        <span
          role="timer"
          aria-label={p.clockOf(player.realName)}
          className={cn(
            'shrink-0 rounded-md px-2.5 py-1 font-display text-2xl font-semibold tabular-nums',
            toMove ? 'bg-ink text-page' : 'text-muted',
            low && 'bg-loss text-on-accent',
          )}
        >
          {formatClock(ms)}
        </span>
      )}
    </div>
  )
}

function Status({ game: g, now, myTurn, waiting }: { game: Received; now: number; myTurn: boolean; waiting: boolean }) {
  const { t, f } = useI18n()
  const p = t.play
  const toMove = g.turn === 'WHITE' ? g.white : g.black
  const live = g.timeControl.kind === 'LIVE'
  const firstMoveLeft = live && g.clock.firstMoveBy ? Math.max(0, Math.ceil((Date.parse(g.clock.firstMoveBy) - Date.parse(g.clock.serverTime) - (now - g.receivedAt)) / 1000)) : null
  return (
    <div className="flex flex-col gap-1">
      <p className="font-display text-xl font-semibold [overflow-wrap:anywhere]" aria-live="polite">
        {waiting ? <Loader2 aria-hidden className="inline size-5 motion-safe:animate-spin" /> : myTurn ? p.yourMove : g.myColour ? p.waitingForMove(plainName(toMove.realName)) : p.moveTo(plainName(toMove.realName))}
      </p>
      {firstMoveLeft !== null && (
        <p className="text-[0.9375rem] text-muted [overflow-wrap:anywhere]">
          {g.tournament
            ? myTurn
              ? p.firstMoveTournament(leftText(p, firstMoveLeft))
              : p.firstMoveOpponentTournament(plainName(toMove.realName), leftText(p, firstMoveLeft))
            : myTurn
              ? p.firstMove(firstMoveLeft)
              : p.firstMoveOpponent(plainName(toMove.realName), firstMoveLeft)}
        </p>
      )}
      {!live && g.clock.deadline && <p className="text-[0.9375rem] text-muted">{p.moveBy(f.relative(g.clock.deadline))}</p>}
    </div>
  )
}

/** "3 min", and seconds in the last minute: a tournament game gives three minutes for the first move. */
function leftText(p: ReturnType<typeof useI18n>['t']['play'], seconds: number): string {
  return seconds >= 60 ? p.minutesLeft(Math.ceil(seconds / 60)) : p.secondsLeft(seconds)
}

function Result({ game: g }: { game: Received }) {
  const p = useI18n().t.play
  if (g.status === 'ABORTED' || !g.result) {
    const noShow = g.tournament && g.endReason === 'FORFEIT'
    return (
      <div className="flex flex-col gap-1">
        <p className="font-display text-xl font-semibold">{noShow ? p.noShow : p.aborted}</p>
        <p className="text-[0.9375rem] text-muted">{noShow ? p.noShowBody : p.abortedBody}</p>
      </div>
    )
  }
  const headline = g.result === 'DRAW' ? p.outcome.DRAW : g.result === 'WHITE_WIN' ? p.outcome.WHITE_WIN(plainName(g.white.realName)) : p.outcome.BLACK_WIN(plainName(g.black.realName))
  return (
    <div className="flex flex-col gap-2">
      <p className="font-display text-xl font-semibold [overflow-wrap:anywhere]">
        <span className="mr-2 tabular-nums">{g.result === 'WHITE_WIN' ? '1–0' : g.result === 'BLACK_WIN' ? '0–1' : '½–½'}</span>
        {headline}
      </p>
      {g.endReason && <p className="text-[0.9375rem] text-muted">{p.endReasons[g.endReason]}</p>}
      {g.ratingChange && (
        <ul className="flex flex-col gap-1 text-[0.9375rem]">
          {([['WHITE', g.white, g.ratingChange.white], ['BLACK', g.black, g.ratingChange.black]] as const).map(([c, who, d]) => (
            <li key={c} className="flex items-center gap-2">
              <PlayerName name={who.realName} fit="line" nickname="hide" className="flex-1" />
              <span className="shrink-0 tabular-nums">{d.after}</span>
              <RatingDelta before={d.before} after={d.after} />
            </li>
          ))}
        </ul>
      )}
      <p className="text-sm text-faint">
        {g.tournament ? (!g.rated ? p.tournamentCasual : g.gameId ? p.tournamentRated : p.tournamentUnrated) : g.rated ? p.countsOnline : p.casualBody}
      </p>
    </div>
  )
}
