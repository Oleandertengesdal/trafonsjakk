import { useCallback, useEffect, useRef, useState } from 'react'
import { useQueryClient } from '@tanstack/react-query'
import { analysisApi, gamesApi } from '../../api/endpoints'
import { positions, type PositionEval } from '../../chess/analysis'
import { DEPTH, type Engine } from '../../chess/engine'
import { settledLocks, withheldEvals } from '../../chess/fairPlay'
import { analyseGame } from '../../chess/gameAnalysis'
import { parseMoves } from '../../chess/moves'

export type AnalyseRun =
  | { status: 'idle' }
  /** Game `index` (0-based) of `total`; `positions` once its moves are known. */
  | { status: 'running'; index: number; total: number; positions: { done: number; total: number } | null; stopping: boolean }
  /** `withheld`: games left for later because they go through a position the engine is off for (fair play). */
  | { status: 'done' | 'stopped'; analysed: number; failed: number; withheld: number }
  /** The engine didn't start. */
  | { status: 'error' }

export const IMPROVE_KEY = ['improve'] as const

/**
 * Analyses games one after another in this browser, the same way the game viewer does (every position
 * at the review depth, saved with analysisApi.save), and refreshes the overview after each one, so their
 * mistakes turn up as exercises. Can be stopped between positions. A game that goes through a position the
 * engine is off for (fair play: an online game being played is in it) isn't saved: it waits for later.
 */
export function useAnalyseGames(getEngine: () => Promise<Engine>) {
  const queryClient = useQueryClient()
  const [run, setRun] = useState<AnalyseRun>({ status: 'idle' })
  const cancelled = useRef(false)
  const running = useRef(false)

  useEffect(
    () => () => {
      cancelled.current = true
    },
    [],
  )

  const start = useCallback(
    async (gameIds: number[]) => {
      if (running.current || gameIds.length === 0) return
      running.current = true
      cancelled.current = false
      const total = gameIds.length
      setRun({ status: 'running', index: 0, total, positions: null, stopping: false })
      let analysed = 0
      let failed = 0
      let withheld = 0
      try {
        let engine: Engine
        try {
          engine = await getEngine()
        } catch {
          setRun({ status: 'error' })
          return
        }
        for (const [index, gameId] of gameIds.entries()) {
          if (cancelled.current) break
          setRun((r) => ({ status: 'running', index, total, positions: null, stopping: r.status === 'running' && r.stopping }))
          try {
            const game = await gamesApi.get(gameId)
            const parsed = parseMoves(game.moves ?? '')
            if (!parsed.ok || parsed.sans.length === 0) {
              failed++
              continue
            }
            const total = parsed.sans.length + 1
            // Fail closed: without the list of locked positions, nothing is analysed
            if ((await settledLocks()).status !== 'ready') {
              failed++
              continue
            }
            const evals = await analyseGame(engine, parsed.sans, {
              cancelled: () => cancelled.current,
              onProgress: (done) =>
                setRun((r) => (r.status === 'running' && r.index === index ? { ...r, positions: { done, total } } : r)),
            })
            if (!evals) break
            const fens = positions(parsed.sans).map((p) => p.fen)
            const shown = withheldEvals(evals, fens)
            if (shown.some((e) => e === null)) {
              withheld++
              continue
            }
            const saved = await analysisApi.save(gameId, DEPTH, shown as PositionEval[])
            queryClient.setQueryData(['analysis', gameId], saved)
            analysed++
            void queryClient.invalidateQueries({ queryKey: IMPROVE_KEY })
          } catch {
            failed++
          }
        }
        setRun({ status: cancelled.current ? 'stopped' : 'done', analysed, failed, withheld })
      } finally {
        running.current = false
      }
    },
    [getEngine, queryClient],
  )

  const stop = useCallback(() => {
    cancelled.current = true
    setRun((r) => (r.status === 'running' ? { ...r, stopping: true } : r))
  }, [])

  return { run, start, stop }
}
