// Replays a game on a board: step through with buttons, arrow keys or by tapping a move. With "Analyse"
// on, the game's review (marks, graph, accuracy) comes from the server if someone has analysed it before;
// otherwise one Stockfish in the browser reviews it and saves the result for everyone. Then the engine
// thinks about the position on the board, and you can try your own moves. Loaded lazily (chess.js, the board).
// Fair play (chess/fairPlay.ts): nothing about a position an online game being played is in, whether from the
// engine, the saved review or this device's own: the panel says why, and the review leaves it out.
import { useCallback, useEffect, useMemo, useRef, useState, type KeyboardEvent } from 'react'
import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query'
import { Chess, type Square } from 'chess.js'
import { ChevronFirst, ChevronLast, ChevronLeft, ChevronRight, FlipVertical2, X } from 'lucide-react'
import { numberedLine, playFrom, positions, reviewGame, terminalScore, winPercent, type PositionEval } from '../../chess/analysis'
import { analysisApi } from '../../api/endpoints'
import type { MoveClass } from '../../chess/classify'
import { DEPTH } from '../../chess/engine'
import { engineAccess } from '../../chess/fairPlay'
import { cachedEvals, hasSecond, withSecond } from '../../chess/gameAnalysis'
import { moveSquares, moveStats, parseMoves } from '../../chess/moves'
import { useOpeningBook } from '../../chess/openingBook'
import { ARROW_DEPTH, useAnalysisMode, useStockfish } from '../../chess/useStockfish'
import { useI18n } from '../../i18n/I18nProvider'
import { useMediaQuery } from '../../lib/useMediaQuery'
import { STEP_KEYS, StepKeysHint } from './StepKeysHint'
import { Button } from '../ui/Button'
import { AnalysisBoard } from './AnalysisBoard'
import { AnalyseButton, EnginePanel } from './EnginePanel'
import { EvalGraph } from './EvalGraph'
import { MoveList } from './MoveList'
import { PlayerName } from './PlayerName'
import { numbered } from './coachText'
import { ReviewCoach } from './ReviewCoach'
import { KeyMoments, ReviewSummary } from './ReviewSummary'

export interface GameViewerProps {
  /** The game, for its saved analysis; without it the review stays in this browser. */
  gameId?: number
  moves: string
  orientation: 'white' | 'black'
  whiteName: string
  blackName: string
  /** For the players' avatars in the review (their usernames); the names otherwise. */
  whiteSeed?: string
  blackSeed?: string
}

/** "12. Nf3" for White's move, "12... Nf6" for Black's. */
function label(sans: string[], ply: number) {
  return numbered(ply, sans[ply - 1])
}

type LineMove = { san: string; uci: string }
/**
 * A line off the game: your own moves, or the engine's best line being played out (`queue`: still to come;
 * `back`: the move to go back to afterwards, the one the coach was talking about). Only a best line that
 * hasn't started yet has no moves.
 */
type Line = { from: number; moves: LineMove[]; queue?: LineMove[]; back?: number }

/** The engine's best line plays itself out one move at a time, this far apart… */
const LINE_STEP_MS = 900
/** …after its first move, which comes sooner: the board has already gone back to where it starts. */
const LINE_FIRST_MS = 450
/** The classes marked on the graph. */
const GRAPH_CLASSES: readonly MoveClass[] = ['brilliant', 'great', 'miss', 'mistake', 'blunder']

export default function GameViewer({ gameId, moves, orientation, whiteName, blackName, whiteSeed, blackSeed }: GameViewerProps) {
  const { t } = useI18n()
  const v = t.viewer
  const e = t.engine
  const parsed = useMemo(() => parseMoves(moves), [moves])
  const sans = parsed.sans
  const squares = useMemo(() => moveSquares(sans), [sans])
  const gamePositions = useMemo(() => (parsed.ok ? positions(sans) : []), [parsed.ok, sans])
  const [ply, setPly] = useState(sans.length) // opens at the final position
  const [flipped, setFlipped] = useState(false)

  // Your own moves to try ("what if…?"): a line branching off the game after `from` moves
  const [line, setLine] = useState<Line | null>(null)
  const [selected, setSelected] = useState<string | null>(null)
  const shown = useMemo(
    () => (line ? playFrom(gamePositions[line.from].fen, line.moves.map((m) => m.san)) : gamePositions[ply]),
    [line, gamePositions, ply],
  )
  const finished = shown ? terminalScore(shown) : null
  const shownPly = line ? line.from + line.moves.length : ply

  const [analysing, toggleAnalysis] = useAnalysisMode()
  const on = analysing && parsed.ok
  // The saved review, if any. undefined while asking; null when there's none (or the server can't say)
  const saved = useQuery({
    queryKey: ['analysis', gameId],
    queryFn: () => analysisApi.get(gameId!),
    enabled: on && gameId !== undefined,
    staleTime: Infinity,
    retry: 1,
  })
  const known =
    gameId === undefined || saved.isError
      ? null
      : saved.data === undefined
        ? undefined
        : saved.data && saved.data.evals.length === sans.length + 1
          ? saved.data.evals
          : null
  const asked = known !== undefined
  // A review saved before second-best scores were asked for can't tell only moves: one made on this device
  // since fills them in (without changing its scores), and you can ask for one
  const older = !!known && !hasSecond(known)
  const local = useMemo(() => (older ? cachedEvals(sans) : null), [older, sans])
  const [upgrade, setUpgrade] = useState(false)
  const engine = useStockfish({
    enabled: on,
    fen: asked && shown && !finished ? shown.fen : null,
    review: parsed.ok && asked && (!known || (older && upgrade && !local)) ? sans : undefined,
  })
  const locks = engine.locks
  const fens = useMemo(() => gamePositions.map((p) => p.fen), [gamePositions])
  const newer = older ? (local ?? engine.evals) : null
  const base = useMemo(() => (known && newer ? withSecond(known, newer) : known), [known, newer])
  // Whatever the source, nothing about a locked position; nothing at all until the list of them is known.
  // Keyed on which of this game's positions are open, not on the list itself: the list changes with every
  // move in any online game, and reviewing (classifying every move) again each poll would be wasted work.
  const open = useMemo(
    () => (locks.status === 'ready' ? fens.map((f) => (engineAccess(f, locks) === 'open' ? '1' : '0')).join('') : null),
    [locks, fens],
  )
  const evals = useMemo(
    () => (on && open !== null ? (base ? base.map((e, i) => (open[i] === '1' ? e : null)) : engine.evals) : null),
    [on, open, base, engine.evals],
  )

  // The server leaves locked positions out of the saved review too: ask again when the list changes
  const lockVersion = locks.status === 'ready' ? locks.version : null
  const { refetch } = saved
  const hasGaps = !!known?.some((ev) => ev === null)
  useEffect(() => {
    if (hasGaps && lockVersion !== null) void refetch()
  }, [hasGaps, lockVersion, refetch])

  // Reviewed here first: save it, so nobody has to do it again (only a complete review: the server needs them all)
  const queryClient = useQueryClient()
  const save = useMutation({
    mutationFn: (ev: PositionEval[]) => analysisApi.save(gameId!, DEPTH, ev),
    onSuccess: (a) => queryClient.setQueryData(['analysis', gameId], a),
  })
  const sent = useRef(false)
  const complete = engine.evals && engine.evals.every((ev) => ev !== null) ? (engine.evals as PositionEval[]) : null
  useEffect(() => {
    if (on && gameId !== undefined && asked && known === null && !saved.isError && complete && !sent.current) {
      sent.current = true
      save.mutate(complete)
    }
  }, [on, gameId, asked, known, saved.isError, complete, save])
  const book = useOpeningBook(on)
  const review = useMemo(() => (evals && parsed.ok ? reviewGame(sans, evals, { book }) : null), [evals, sans, parsed.ok, book])
  const wide = useMediaQuery('(min-width: 640px)')

  // The coach's "show best move": the arrow for the move that was better than the one on the board
  const [bestShownAt, setBestShownAt] = useState<number | null>(null)
  const [lineBusy, setLineBusy] = useState(false)

  const go = useCallback(
    (p: number) => {
      setSelected(null)
      setLine(null)
      setBestShownAt(null)
      setPly(Math.max(0, Math.min(sans.length, p)))
    },
    [sans.length],
  )

  // The engine's best line plays itself out, then stays on the board until you go back to the game
  useEffect(() => {
    if (!line?.queue?.length) return
    const timer = window.setTimeout(
      () => setLine((l) => (l?.queue?.length ? { ...l, moves: [...l.moves, l.queue[0]], queue: l.queue.slice(1) } : l)),
      line.moves.length === 0 ? LINE_FIRST_MS : LINE_STEP_MS,
    )
    return () => window.clearTimeout(timer)
  }, [line])

  /** "Play the best line": from before the move on the board, the engine's line (or just its move, if it can't say more). */
  const { bestLine } = engine
  // Each request gets a number; moving on, or switching analysis off, makes an unfinished one stale
  const lineRequest = useRef(0)
  useEffect(() => {
    lineRequest.current++
  }, [ply, on])
  const playBestLine = useCallback(async () => {
    const request = ++lineRequest.current
    const m = review?.moves[ply - 1]
    if (!m?.bestUci) return
    const from = ply - 1
    const fen = gamePositions[from].fen
    // Straight away, while the engine looks: back to where the move was played, the better one as an arrow.
    // The line then starts from there, one move at a time, rather than undoing the move and playing another
    // in one jump
    setSelected(null)
    setBestShownAt(ply)
    setLineBusy(true)
    let pv: string[] = [m.bestUci]
    try {
      const found = await bestLine(fen)
      if (found[0] === m.bestUci) pv = found.slice(0, 10)
    } catch {
      // No engine to ask (or not for this position): the best move alone
    }
    setLineBusy(false)
    // You went on to another move (or switched analysis off) while the engine looked: don't pull the board back
    if (request !== lineRequest.current) {
      setBestShownAt(null)
      return
    }
    const chess = new Chess(fen)
    const played: LineMove[] = []
    for (const uci of pv) {
      try {
        const mv = chess.move({ from: uci.slice(0, 2), to: uci.slice(2, 4), promotion: uci[4] })
        played.push({ san: mv.san, uci: mv.from + mv.to + (mv.promotion ?? '') })
      } catch {
        break
      }
    }
    if (played.length === 0) return
    setSelected(null)
    setBestShownAt(null)
    setLine({ from, moves: [], queue: played, back: ply })
  }, [review, ply, gamePositions, bestLine])

  /** A move made on the board: the game's own next move steps forward; anything else starts or extends your line. */
  const tryMove = useCallback(
    (from: string, to: string, promotion = 'q'): boolean => {
      if (!shown) return false
      let move
      try {
        move = new Chess(shown.fen).move({ from, to, promotion })
      } catch {
        return false
      }
      setSelected(null)
      if (!line && sans[ply] === move.san) {
        setPly(ply + 1)
        return true
      }
      const played = { san: move.san, uci: move.from + move.to }
      // Your own move ends a best line that was still playing out
      setLine((l) => ({ from: l?.from ?? ply, moves: [...(l?.moves ?? []), played] }))
      return true
    },
    [shown, line, sans, ply],
  )

  const onSquare = useCallback(
    (square: string) => {
      if (!shown) return
      if (selected && selected !== square && tryMove(selected, square)) return
      const piece = new Chess(shown.fen).get(square as Square)
      setSelected(piece && piece.color === shown.toMove && square !== selected ? square : null)
    },
    [shown, selected, tryMove],
  )

  const play = useCallback((uci: string) => tryMove(uci.slice(0, 2), uci.slice(2, 4), uci[4] ?? 'q'), [tryMove])
  const graph = useMemo(
    () =>
      evals && review
        ? {
            wins: evals.map((ev) => (ev ? winPercent(ev.score) : null)),
            marks: review.moves
              .filter((m) => m.kind && GRAPH_CLASSES.includes(m.kind))
              .map((m) => ({ ply: m.ply, kind: m.kind!, label: t.review.graphDot(numbered(m.ply, m.san), t.review.classes[m.kind!]) })),
          }
        : null,
    [evals, review, t],
  )

  /** One move back in your own line; past its first move you're back in the game. */
  function back() {
    setSelected(null)
    setLine((l) => (l && l.moves.length > 1 ? { from: l.from, moves: l.moves.slice(0, -1) } : null))
  }

  function onKeyDown(ev: KeyboardEvent) {
    if (line && (ev.key === 'ArrowLeft' || ev.key === 'ArrowUp')) {
      ev.preventDefault()
      back()
      return
    }
    if (line && (ev.key === 'ArrowRight' || ev.key === 'ArrowDown')) return
    const next = { ArrowLeft: ply - 1, ArrowRight: ply + 1, Home: 0, End: sans.length, ArrowUp: ply - 1, ArrowDown: ply + 1 }[ev.key]
    if (next !== undefined) {
      ev.preventDefault()
      go(next)
    }
  }

  if (!parsed.ok) {
    // Saved as text that isn't a legal game (older games, typos): show it as written
    return <p className="max-h-64 overflow-auto rounded-control bg-page px-3 py-2.5 text-[0.875rem] leading-relaxed whitespace-pre-wrap">{moves}</p>
  }

  const whiteAtBottom = (orientation === 'white') !== flipped
  const lastPly = line && line.moves.length === 0 ? line.from : ply
  const lastMove = line?.moves.length ? line.moves[line.moves.length - 1].uci : lastPly > 0 ? squares[lastPly - 1].from + squares[lastPly - 1].to : null
  // The live engine has the say once it's thinking; until then (and off the board's own line) the review
  const top = engine.state.status === 'ready' ? engine.state.lines[0] : undefined
  const reviewed = !line && evals ? evals[ply] : undefined
  // Until the engine has a first thought about a new position (your own moves have no review) the bar keeps the last one
  const score = on ? (finished ?? top?.score ?? reviewed?.score ?? (engine.holdsLastEval ? 'pending' : null)) : null
  const current = review && !line && ply > 0 ? review.moves[ply - 1] : null
  const showingBest = !line && bestShownAt === ply && !!current?.bestSan
  // While the best line plays itself out, its next move: the piece then goes where the arrow says (the engine's
  // own arrow for each passing position would come and go between the moves)
  const upcoming = line?.queue?.[0]?.uci ?? null
  const best = on ? (showingBest ? current!.bestUci : (upcoming ?? (top && top.depth >= ARROW_DEPTH ? top.pv[0] : null) ?? reviewed?.best ?? null)) : null
  const badge = current?.kind && !showingBest ? { square: squares[ply - 1].to, kind: current.kind, label: t.review.classes[current.kind], id: ply } : null
  // Showing the better move: the board steps back to where it could have been played, with the arrow on it
  const boardFen = showingBest ? gamePositions[ply - 1].fen : (shown?.fen ?? 'start')
  const boardLast = showingBest ? (ply > 1 ? squares[ply - 2].from + squares[ply - 2].to : null) : lastMove
  const boardScore = showingBest ? (evals?.[ply - 1]?.score ?? score) : score
  const coach = on && review && !line
  const whole = on && review && review.withheld === 0 ? review : null
  const engineCanPlay = engine.state.status === 'ready'

  const graphView = graph && (
    <EvalGraph wins={graph.wins} marks={graph.marks} ply={line ? line.from : ply} label={t.analysis.graph} onSelect={go} />
  )
  const moments = on && review && <KeyMoments review={review} ply={line ? -1 : ply} onGo={go} />
  const summary = whole && (
    <ReviewSummary
      review={whole}
      white={{ name: whiteName, seed: whiteSeed ?? whiteName }}
      black={{ name: blackName, seed: blackSeed ?? blackName }}
      split={wide}
      footer={
        older && !newer ? (
          <div data-testid="older-review" className="mt-2.5 flex flex-wrap items-center justify-between gap-2 border-t border-line pt-2.5">
            <p className="min-w-0 flex-1 basis-56 text-[0.8125rem] text-muted">{t.review.olderReview}</p>
            <Button variant="secondary" size="sm" loading={upgrade} onClick={() => setUpgrade(true)}>
              {t.review.reanalyse}
            </Button>
          </div>
        ) : null
      }
    />
  )

  return (
    <div
      role="group"
      aria-label={v.title}
      tabIndex={0}
      onKeyDown={onKeyDown}
      aria-keyshortcuts={`${STEP_KEYS} ArrowUp ArrowDown`}
      className="grid grid-cols-1 gap-5 rounded-control focus-visible:outline-2 focus-visible:outline-offset-4 focus-visible:outline-accent sm:grid-cols-[minmax(0,26rem)_minmax(0,1fr)] xl:grid-cols-[minmax(0,32rem)_minmax(0,1fr)]"
    >
      {wide && summary && <div className="sm:col-span-2">{summary}</div>}
      <div className="flex min-w-0 flex-col gap-3">
        <AnalysisBoard
          id="game-viewer"
          fen={boardFen}
          orientation={whiteAtBottom ? 'white' : 'black'}
          lastMove={boardLast}
          best={best}
          score={boardScore}
          bar={on}
          interactive={on && !showingBest}
          selected={selected}
          onMove={tryMove}
          onSquare={onSquare}
          badge={on ? badge : null}
        />
        <div className="flex flex-wrap items-center justify-between gap-2">
          <div className="flex gap-1">
            <Button variant="secondary" size="sm" aria-label={v.start} title={v.start} disabled={!line && ply === 0} onClick={() => go(0)}>
              <ChevronFirst aria-hidden className="size-4.5" />
            </Button>
            <Button variant="secondary" size="sm" aria-label={v.prev} title={v.prev} disabled={!line && ply === 0} onClick={() => (line ? back() : go(ply - 1))}>
              <ChevronLeft aria-hidden className="size-4.5" />
            </Button>
            <Button variant="secondary" size="sm" aria-label={v.next} title={v.next} disabled={!!line || ply === sans.length} onClick={() => go(ply + 1)}>
              <ChevronRight aria-hidden className="size-4.5" />
            </Button>
            <Button variant="secondary" size="sm" aria-label={v.end} title={v.end} disabled={!line && ply === sans.length} onClick={() => go(sans.length)}>
              <ChevronLast aria-hidden className="size-4.5" />
            </Button>
            <StepKeysHint className="ml-1.5" />
          </div>
          <div className="flex gap-1">
            <AnalyseButton on={analysing} onClick={toggleAnalysis} />
            <Button variant="ghost" size="sm" aria-label={t.moves.flip} title={t.moves.flip} onClick={() => setFlipped((x) => !x)}>
              <FlipVertical2 aria-hidden className="size-4.5" />
            </Button>
          </div>
        </div>
        {wide && graphView}
        {wide && moments}
      </div>

      <div className="flex min-w-0 flex-col gap-3">
        {line ? (
          <div data-testid="viewer-line" aria-live="polite" className="flex items-start justify-between gap-3 rounded-control bg-brand/8 px-3 py-2">
            <div className="min-w-0">
              <p className="text-[0.8125rem] text-muted">
                {line.queue?.length
                  ? t.review.playingLine
                  : line.back !== undefined
                    ? t.review.bestLine
                    : line.from === 0
                      ? e.variationStart
                      : e.variation(label(sans, line.from))}
              </p>
              <p className="font-mono text-sm font-medium">{lineText(line)}</p>
            </div>
            <button
              type="button"
              onClick={() => go(line.back ?? line.from)}
              aria-label={e.backToGame}
              title={e.backToGame}
              className="tap -mr-1 shrink-0 rounded-[8px] p-1.5 text-muted hover:bg-raised hover:text-ink"
            >
              <X aria-hidden className="size-4.5" />
            </button>
          </div>
        ) : coach ? (
          <>
            <p data-testid="viewer-status" className="sr-only">
              {ply === 0 ? v.startPosition : v.afterMove(label(sans, ply))}
            </p>
            <ReviewCoach
              review={review}
              ply={ply}
              showingBest={showingBest}
              onToggleBest={() => setBestShownAt((at) => (at === ply ? null : ply))}
              onPlayLine={engineCanPlay || current?.bestUci ? () => void playBestLine() : null}
              lineBusy={lineBusy}
              onGo={go}
            />
          </>
        ) : (
          <div aria-live="polite">
            <p data-testid="viewer-status" className="font-medium">
              {ply === 0 ? v.startPosition : v.afterMove(label(sans, ply))}
            </p>
          </div>
        )}

        {!wide && graphView}

        <EnginePanel
          state={engine.state}
          finished={finished !== null}
          ply={shownPly}
          fen={shown?.fen ?? ''}
          onPlay={play}
        />

        <MoveList sans={sans} ply={line ? line.from : ply} review={review} onSelect={go} />

        {on && review && review.withheld > 0 && (
          <p data-testid="review-withheld" className="border-t border-line pt-3 text-[0.875rem] text-muted">
            {t.analysis.withheld(review.withheld)}
          </p>
        )}
        {!wide && summary}
        {!wide && moments}
        {!on && <GameNumbers sans={sans} whiteName={whiteName} blackName={blackName} />}
        {on && <p className="hidden text-[0.75rem] text-faint sm:block">{e.tryMoves}</p>}
      </div>
    </div>
  )
}

function lineText(line: Line) {
  const text = numberedLine(
    line.moves.map((m) => m.san),
    line.from,
  )
  return `${text.first} ${text.rest}`.trim()
}

/** A few numbers about the game, when not analysing. */
function GameNumbers({ sans, whiteName, blackName }: { sans: string[]; whiteName: string; blackName: string }) {
  const v = useI18n().t.viewer
  const stats = useMemo(() => moveStats(sans), [sans])
  const castled = (c: 'short' | 'long' | null) => (c === 'short' ? v.castledShort : c === 'long' ? v.castledLong : v.castledNone)
  const rows: [string, string | number, string | number][] = [
    [v.captures, stats.white.captures, stats.black.captures],
    [v.checks, stats.white.checks, stats.black.checks],
    [v.castled, castled(stats.white.castled), castled(stats.black.castled)],
  ]
  if (stats.white.promotions + stats.black.promotions > 0) rows.push([v.promotions, stats.white.promotions, stats.black.promotions])
  return (
    <table aria-label={v.statsTitle} className="w-full table-fixed border-t border-line text-sm">
      <caption className="mt-3 mb-2 text-left text-[0.8125rem] text-muted">
        {v.length(stats.moves)}
        {stats.end.kind === 'checkmate' && `. ${v.endedMate}`}
        {stats.end.kind === 'stalemate' && `. ${v.endedStalemate}`}
      </caption>
      <thead>
        <tr className="text-[0.8125rem] text-muted">
          <th scope="col" className="w-[34%] pb-1 text-left font-normal">
            <span className="sr-only">{v.statsTitle}</span>
          </th>
          <th scope="col" className="pb-1 pl-2 text-right align-bottom font-normal">
            <PlayerName name={whiteName} fit="clamp" nickname="hide" />
          </th>
          <th scope="col" className="pb-1 pl-2 text-right align-bottom font-normal">
            <PlayerName name={blackName} fit="clamp" nickname="hide" />
          </th>
        </tr>
      </thead>
      <tbody>
        {rows.map(([name, w, b]) => (
          <tr key={name} className="border-t border-line">
            <th scope="row" className="py-1.5 text-left font-normal text-muted">
              {name}
            </th>
            <td className="py-1.5 text-right tabular-nums">{w}</td>
            <td className="py-1.5 text-right tabular-nums">{b}</td>
          </tr>
        ))}
      </tbody>
    </table>
  )
}
