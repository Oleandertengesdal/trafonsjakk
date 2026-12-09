import { useCallback, useEffect, useRef, useState } from 'react'
import { useMutation, useQueryClient } from '@tanstack/react-query'
import { improveApi } from '../../api/endpoints'
import type { ImproveOverview, Mistake } from '../../api/types'
import { uciToSan } from '../../chess/analysis'
import { assertEngineAllowed, EngineWithheld } from '../../chess/fairPlay'
import { finishedWin, verdict, winFor, type Verdict } from './judge'
import { IMPROVE_KEY } from './useAnalyseGames'
import type { LazyEngine } from './useLazyEngine'

export type Tried = { uci: string; san: string; fen: string }

export type ExercisePhase =
  /** Your move. */
  | { kind: 'move' }
  /** The engine is looking at the position after your move. */
  | ({ kind: 'checking' } & Tried)
  /** `same`: the move you played in the game. `withheld`: the engine is off for the position after it (fair play). */
  | ({ kind: 'result'; verdict: Verdict; same: boolean; withheld: boolean } & Tried)
  /** The engine's move, played on the board. */
  | { kind: 'answer' }

/**
 * One exercise, from one view of it: your move is judged (the engine's move at once, others by the engine),
 * and the first result — solved, not solved, or giving up — is reported once to the server.
 */
export function useExercise(mistake: Mistake, engine: LazyEngine) {
  const queryClient = useQueryClient()
  const [phase, setPhase] = useState<ExercisePhase>({ kind: 'move' })
  const reported = useRef(false)

  const attempt = useMutation({
    mutationFn: (solved: boolean) => improveApi.attempt(mistake.gameId, mistake.ply, solved),
    onSuccess: (updated) =>
      queryClient.setQueryData<ImproveOverview>(IMPROVE_KEY, (o) =>
        o ? { ...o, mistakes: o.mistakes.map((m) => (m.gameId === updated.gameId && m.ply === updated.ply ? updated : m)) } : o,
      ),
  })
  const { mutate } = attempt
  const report = useCallback(
    (solved: boolean) => {
      if (reported.current) return
      reported.current = true
      mutate(solved)
    },
    [mutate],
  )

  // Start the engine now, so checking the first move doesn't wait for it
  const { get } = engine
  useEffect(() => {
    get().catch(() => {})
  }, [get])

  const play = useCallback(
    async (uci: string, fenAfter: string) => {
      const tried: Tried = { uci, san: uciToSan(mistake.fen, uci) ?? uci, fen: fenAfter }
      let v: Verdict
      let withheld = false
      if (uci === mistake.played.uci) v = { kind: 'wrong', win: mistake.winAfter }
      else if (uci === mistake.best.uci) v = { kind: 'right' }
      else {
        let win = finishedWin(fenAfter)
        if (win === null) {
          setPhase({ kind: 'checking', ...tried })
          try {
            const e = await get()
            await assertEngineAllowed(fenAfter) // the engine checks too; this keeps the question from being asked
            win = winFor(mistake.colour, (await e.evaluate(fenAfter)).score)
          } catch (e) {
            win = null // no engine: only the engine's move counts
            withheld = e instanceof EngineWithheld
          }
        }
        v = verdict(mistake, uci, win)
      }
      report(v.kind !== 'wrong')
      setPhase({ kind: 'result', verdict: v, same: uci === mistake.played.uci, withheld, ...tried })
    },
    [mistake, get, report],
  )

  const retry = useCallback(() => setPhase({ kind: 'move' }), [])
  const showAnswer = useCallback(() => {
    report(false)
    setPhase({ kind: 'answer' })
  }, [report])

  return { phase, play, retry, showAnswer, saveFailed: attempt.isError }
}
