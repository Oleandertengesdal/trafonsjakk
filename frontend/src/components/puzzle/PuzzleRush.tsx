// Puzzle Rush: pick a mode, play a run, see how it went, go again.
import { useState } from 'react'
import { useQueryClient } from '@tanstack/react-query'
import { puzzlesApi } from '../../api/endpoints'
import type { RushMode, RushResult, RushRun } from '../../api/types'
import { useWakeLock } from '../../hooks/useWakeLock'
import { useErrorText } from '../../i18n/useErrorText'
import { useToast } from '../ui/Toast'
import { RushPicker } from './RushPicker'
import { RushRunView } from './RushRunView'
import type { RushEnd, RushTry } from './RushStrip'
import { RushSummary } from './RushSummary'
import { puzzleKeys } from './useReportAttempt'

type Phase =
  | { kind: 'pick' }
  | { kind: 'run'; run: RushRun }
  | { kind: 'done'; run: RushRun; tries: RushTry[]; reason: RushEnd; result: RushResult | null; saving: boolean }

export function PuzzleRush() {
  const qc = useQueryClient()
  const toast = useToast()
  const errorText = useErrorText()
  const [phase, setPhase] = useState<Phase>({ kind: 'pick' })
  const [starting, setStarting] = useState<RushMode | null>(null)
  useWakeLock(phase.kind === 'run')

  async function start(mode: RushMode) {
    setStarting(mode)
    try {
      setPhase({ kind: 'run', run: await puzzlesApi.startRush(mode) })
    } catch (e) {
      toast(errorText(e), 'error')
    } finally {
      setStarting(null)
    }
  }

  async function finish(run: RushRun, tries: RushTry[], reason: RushEnd) {
    setPhase({ kind: 'done', run, tries, reason, result: null, saving: true })
    const update = (result: RushResult | null) =>
      setPhase((ph) => (ph.kind === 'done' && ph.run.id === run.id ? { ...ph, result, saving: false } : ph))
    try {
      update(await puzzlesApi.finishRush(run.id, tries.map(({ id, solved }) => ({ id, solved }))))
      void qc.invalidateQueries({ queryKey: puzzleKeys.me })
      void qc.invalidateQueries({ queryKey: puzzleKeys.leaderboard })
    } catch (e) {
      toast(errorText(e), 'error')
      update(null)
    }
  }

  if (phase.kind === 'run') {
    return <RushRunView key={phase.run.id} run={phase.run} onEnd={(tries, reason) => void finish(phase.run, tries, reason)} />
  }
  if (phase.kind === 'done') {
    return (
      <RushSummary
        tries={phase.tries}
        reason={phase.reason}
        result={phase.result}
        saving={phase.saving}
        starting={starting !== null}
        onAgain={() => void start(phase.run.mode)}
        onPick={() => setPhase({ kind: 'pick' })}
      />
    )
  }
  return <RushPicker onStart={(mode) => void start(mode)} starting={starting} />
}
