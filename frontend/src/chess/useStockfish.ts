import { useCallback, useEffect, useMemo, useRef, useState } from 'react'
import { positions, type EngineLine } from './analysis'
import { Engine } from './engine'
import { engineAccess, EngineWithheld, withheldEvals, type EngineAccess } from './fairPlay'
import { analyseGame, cachedEvals, cacheKey, type ReviewEvals } from './gameAnalysis'
import { useLockedPositions } from './useLockedPositions'

/** What the engine is doing for the board. */
export type StockfishState =
  | { status: 'off' }
  | { status: 'loading' }
  | { status: 'error' }
  /** Going through every position of the game once (the review: marks, graph, accuracy). */
  | { status: 'reviewing'; done: number; total: number }
  /** Thinking about the position on the board; `lines` is empty until its first thought. */
  | { status: 'ready'; depth: number; lines: EngineLine[] }
  /**
   * Not looking at the position on the board (fair play): it's in an online game being played (`locked`), or
   * the list of those positions couldn't be fetched (`unavailable`).
   */
  | { status: 'withheld'; reason: Exclude<EngineAccess, 'open' | 'checking'> }

/**
 * The engine is on its way to an evaluation of the board's position (starting, reviewing the game first, or
 * thinking): a board's evaluation bar can keep the last one meanwhile. Not when it may not look (fair play).
 */
export const evaluating = (state: StockfishState) => state.status === 'loading' || state.status === 'reviewing' || state.status === 'ready'

/**
 * May a board's evaluation bar keep showing the last score while the engine gets to this position? Only when
 * the position is known to be open: a locked position, or one not checked yet, gets no score at all, not the
 * one before it (which would be close to its own).
 */
export const holdsLastEval = (state: StockfishState, access: EngineAccess) => access === 'open' && evaluating(state)

/** Below this depth the engine's first choice still jumps around: no arrow yet, so the board stays calm. */
export const ARROW_DEPTH = 8
/** "Play the best line": searched this deep, or for at most this long. */
export const LINE_DEPTH = 16
export const LINE_MS = 2500

/** How often the screen follows the engine, which reports many times a second. */
const REFRESH_MS = 300
/** Stepping quickly through moves shouldn't start a search for every one of them. */
const SETTLE_MS = 250

/** Same lines, same depth: nothing new to draw. */
function signature(depth: number, lines: EngineLine[]) {
  return `${depth}|${lines.map((l) => `${l.rank}:${'cp' in l.score ? l.score.cp : `m${l.score.mate}`}:${l.pv.slice(0, 6).join(' ')}`).join('|')}`
}

/**
 * One Stockfish for one board. While `enabled`, it first reviews the whole game (`review`: its moves, each
 * position once, remembered on this device), then thinks about `fen`, the position on the board, reporting
 * its best lines as it looks deeper. A new position (a move, stepping back, your own move) starts over.
 * One engine does both, so the device never runs two at once; it rests while the page is hidden.
 * <p>
 * Fair play (chess/fairPlay.ts): while enabled it keeps the list of positions the engine is off for up to date,
 * evaluates nothing until that list has come, never looks at a position on it (`withheld`), and the review's
 * evaluations of such positions are null. Once they're free again the review fills them in.
 */
export function useStockfish({ enabled, fen, review }: { enabled: boolean; fen: string | null; review?: string[] }) {
  const engine = useRef<Engine | null>(null)
  const [loaded, setLoaded] = useState(0)
  const [failed, setFailed] = useState(false)
  const locks = useLockedPositions(enabled)
  const access: EngineAccess = fen ? engineAccess(fen, locks) : 'open'
  const lockVersion = locks.status === 'ready' ? locks.version : null

  const key = review ? cacheKey(review) : null
  const fens = useMemo(() => (review ? positions(review).map((p) => p.fen) : null), [review])
  const cached = useMemo(() => (key && review ? cachedEvals(review) : null), [key, review])
  const [computed, setComputed] = useState<{ key: string; evals: ReviewEvals } | null>(null)
  const raw = cached ?? (computed && computed.key === key ? computed.evals : null)
  // Gaps the engine may now fill (their positions are free again) send the review back to work on them
  const gapsToFill = !!raw && !!fens && locks.status === 'ready' && raw.some((e, i) => e === null && engineAccess(fens[i], locks) === 'open')
  const needsReview = !!review && (!raw || gapsToFill)
  const evals = useMemo(() => (raw && fens ? withheldEvals(raw, fens, locks) : null), [raw, fens, locks])
  const [progress, setProgress] = useState<{ key: string; done: number } | null>(null)
  const [result, setResult] = useState<{ fen: string; depth: number; lines: EngineLine[] } | null>(null)

  // The engine itself, while analysis is on
  useEffect(() => {
    if (!enabled) return
    let cancelled = false
    Engine.load().then(
      (e) => {
        if (cancelled) return e.terminate()
        engine.current = e
        setFailed(false)
        setLoaded((n) => n + 1)
      },
      () => !cancelled && setFailed(true),
    )
    return () => {
      cancelled = true
      engine.current?.terminate()
      engine.current = null
    }
  }, [enabled])

  // The review: every position of the game, once (not before the list of locked positions is known)
  useEffect(() => {
    const e = engine.current
    if (!enabled || !e || !needsReview || !review || !key || lockVersion === null) return
    let cancelled = false
    ;(async () => {
      await Promise.resolve()
      const out = await analyseGame(e, review, {
        onProgress: (done) => setProgress({ key, done }),
        cancelled: () => cancelled,
        known: raw,
      })
      if (cancelled || !out) return
      setComputed({ key, evals: out })
    })().catch(() => !cancelled && setFailed(true))
    return () => {
      cancelled = true
    }
  }, [enabled, loaded, needsReview, review, key, lockVersion, raw])

  // Thinking about the position on the board, once the review is done, if the engine may look at it
  useEffect(() => {
    const e = engine.current
    if (!enabled || !e || !fen || needsReview || access !== 'open') return
    let current = true
    let shown = ''
    const best = new Map<number, EngineLine>()
    let flushTimer: number | null = null
    const flush = () => {
      flushTimer = null
      if (!current) return
      const lines = [...best.values()].sort((a, b) => a.rank - b.rank)
      const depth = lines[0]?.depth ?? 0
      const sig = signature(depth, lines)
      if (sig === shown) return
      shown = sig
      setResult({ fen, depth, lines })
    }
    const search = () => {
      if (!current || document.visibilityState === 'hidden') return
      best.clear()
      e.analyse(fen, (line) => {
        if (!current) return
        best.set(line.rank, line)
        flushTimer ??= window.setTimeout(flush, REFRESH_MS)
      }).catch((err) => current && !(err instanceof EngineWithheld) && setFailed(true))
    }
    const settle = window.setTimeout(search, SETTLE_MS)
    // Rest while the page is hidden, and carry on when it's back
    const onVisibility = () => (document.visibilityState === 'hidden' ? void e.halt() : search())
    document.addEventListener('visibilitychange', onVisibility)
    return () => {
      current = false
      window.clearTimeout(settle)
      if (flushTimer !== null) window.clearTimeout(flushTimer)
      document.removeEventListener('visibilitychange', onVisibility)
      void e.halt()
    }
  }, [enabled, loaded, fen, needsReview, access])

  /**
   * The engine's best line from `fen` (UCI moves), for playing it out on the board: searched to LINE_DEPTH or
   * for LINE_MS, whichever comes first. Stops the search of the position on the board, which starts again once
   * the board moves. Fails with EngineWithheld for a position the engine is off for, like every search.
   */
  const bestLine = useCallback((fen: string): Promise<string[]> => {
    const e = engine.current
    if (!e) return Promise.reject(new Error('Engine not running'))
    return new Promise<string[]>((resolve, reject) => {
      let pv: string[] = []
      let settled = false
      const finish = () => {
        if (settled) return
        settled = true
        window.clearTimeout(timer)
        resolve(pv)
      }
      const timer = window.setTimeout(finish, LINE_MS)
      e.analyse(
        fen,
        (line) => {
          if (line.rank !== 1) return
          pv = line.pv
          if (line.depth >= LINE_DEPTH) finish()
        },
        { depth: LINE_DEPTH, lines: 1 },
      ).catch((err) => {
        if (settled) return
        settled = true
        window.clearTimeout(timer)
        reject(err)
      })
    })
  }, [])

  let state: StockfishState
  if (!enabled) state = { status: 'off' }
  else if (failed) state = { status: 'error' }
  else if (locks.status === 'unavailable') state = { status: 'withheld', reason: 'unavailable' }
  else if (!loaded || locks.status === 'checking') state = { status: 'loading' }
  else if (needsReview && review) state = { status: 'reviewing', done: progress?.key === key ? progress.done : 0, total: review.length + 1 }
  else if (access === 'locked') state = { status: 'withheld', reason: 'locked' }
  else state = result && result.fen === fen ? { status: 'ready', depth: result.depth, lines: result.lines } : { status: 'ready', depth: 0, lines: [] }
  return { state, evals, locks, bestLine, holdsLastEval: holdsLastEval(state, access) }
}

const MODE_KEY = 'tf-analysis-mode'

/** Analysis on or off, remembered on this device (the same choice for live games and finished ones). */
export function useAnalysisMode(): [boolean, () => void] {
  const [on, setOn] = useState(() => {
    try {
      return localStorage.getItem(MODE_KEY) === 'on'
    } catch {
      return false
    }
  })
  const toggle = useCallback(() => {
    setOn((was) => {
      try {
        localStorage.setItem(MODE_KEY, was ? 'off' : 'on')
      } catch {
        // Not remembered, that's all
      }
      return !was
    })
  }, [])
  return [on, toggle]
}
