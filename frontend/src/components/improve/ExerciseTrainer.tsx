import { lazy, Suspense, useEffect, useMemo, useRef } from 'react'
import { Chess } from 'chess.js'
import { ArrowLeft, ArrowRight, CheckCircle2, Eye, Loader2, RotateCcw, XCircle } from 'lucide-react'
import type { Mistake } from '../../api/types'
import { useI18n } from '../../i18n/I18nProvider'
import type { Mark } from '../chess/PlayBoard'
import { Button } from '../ui/Button'
import { Skeleton } from '../ui/Skeleton'
import { numberedMove } from './judge'
import { JudgementBadge, MistakeContext } from './MistakeMeta'
import { MoveInput } from './MoveInput'
import { useExercise, type ExercisePhase } from './useExercise'
import type { LazyEngine } from './useLazyEngine'
import { plainName } from '../../lib/names'

const PlayBoard = lazy(() => import('../chess/PlayBoard'))

/** The position after `uci` (the engine's move, to show the answer). */
function after(fen: string, uci: string): string {
  try {
    const chess = new Chess(fen)
    chess.move({ from: uci.slice(0, 2), to: uci.slice(2, 4), promotion: uci[4] })
    return chess.fen()
  } catch {
    return fen
  }
}

function board(mistake: Mistake, phase: ExercisePhase): { fen: string; lastMove: string | null; marks: Record<string, Mark> } {
  switch (phase.kind) {
    case 'move':
      return { fen: mistake.fen, lastMove: mistake.lastMove, marks: {} }
    case 'checking':
      return { fen: phase.fen, lastMove: phase.uci, marks: {} }
    case 'result':
      return {
        fen: phase.fen,
        lastMove: phase.uci,
        marks:
          phase.verdict.kind === 'wrong'
            ? { [phase.uci.slice(0, 2)]: 'wrong', [phase.uci.slice(2, 4)]: 'wrong' }
            : { [phase.uci.slice(2, 4)]: 'right' },
      }
    case 'answer':
      return { fen: after(mistake.fen, mistake.best.uci), lastMove: mistake.best.uci, marks: { [mistake.best.uci.slice(2, 4)]: 'right' } }
  }
}

/**
 * One exercise: the position before your mistake, from your side, with the opponent's last move marked.
 * Play a better move (on the board or typed); see whether it was right, good too, or why not.
 * Give it a `key` per view: a new view starts from scratch and reports its own first result.
 */
export function ExerciseTrainer({
  mistake,
  index,
  total,
  engine,
  onNext,
  onBack,
}: {
  mistake: Mistake
  index: number
  total: number
  engine: LazyEngine
  onNext: (() => void) | null
  onBack: () => void
}) {
  const { t, f } = useI18n()
  const i = t.improve
  const { phase, play, retry, showAnswer, saveFailed } = useExercise(mistake, engine)
  const heading = useRef<HTMLHeadingElement>(null)
  useEffect(() => heading.current?.focus(), [])

  const shown = useMemo(() => board(mistake, phase), [mistake, phase])
  const colour = mistake.colour === 'WHITE' ? t.common.white : t.common.black
  const pct = (win: number) => f.pct(win / 100)
  const best = numberedMove(mistake.ply, mistake.best.san)
  const engineOff = engine.status === 'error'
  const done = phase.kind === 'answer' || (phase.kind === 'result' && phase.verdict.kind !== 'wrong')

  return (
    <section aria-labelledby="exercise-title" className="grid grid-cols-1 gap-5 sm:grid-cols-[minmax(0,26rem)_minmax(0,1fr)]">
      <div className="flex min-w-0 flex-col gap-3">
        <div data-exercise-phase={phase.kind}>
          <Suspense fallback={<Skeleton className="aspect-square w-full" />}>
            <PlayBoard
              fen={shown.fen}
              orientation={mistake.colour}
              movable={phase.kind === 'move' ? mistake.colour : null}
              lastMove={shown.lastMove}
              onMove={(uci, fen) => void play(uci, fen)}
              marks={shown.marks}
            />
          </Suspense>
        </div>
        <MoveInput fen={mistake.fen} disabled={phase.kind !== 'move'} onMove={(uci, fen) => void play(uci, fen)} />
      </div>

      <div className="flex min-w-0 flex-col gap-4">
        <div>
          <p className="text-[0.8125rem] text-muted">{i.counter(index + 1, total)}</p>
          <h2 id="exercise-title" ref={heading} tabIndex={-1} className="mt-1 flex flex-wrap items-center gap-2 font-display text-lg font-semibold focus:outline-none">
            <JudgementBadge judgement={mistake.judgement} />
            <span className="min-w-0 [overflow-wrap:anywhere]">{i.against(plainName(mistake.opponent.realName))}</span>
          </h2>
          <MistakeContext mistake={mistake} className="mt-1" />
        </div>

        <div aria-live="polite" className="flex flex-col gap-2 rounded-control bg-raised/60 px-4 py-3 text-[0.9375rem]">
          {phase.kind === 'move' && (
            <>
              <p>{i.prompt(numberedMove(mistake.ply, mistake.played.san), mistake.judgement === 'BLUNDER')}</p>
              <p className="text-[0.8125rem] text-muted">{i.yourMove(colour)}</p>
              {engineOff && <p className="text-[0.8125rem] text-muted">{i.engineOff}</p>}
            </>
          )}
          {phase.kind === 'checking' && (
            <p className="flex items-center gap-2">
              <Loader2 aria-hidden className="size-4 animate-spin" />
              {i.checking}
            </p>
          )}
          {phase.kind === 'result' && <Result phase={phase} best={best} winBefore={mistake.winBefore} pct={pct} engineOff={engineOff} />}
          {phase.kind === 'answer' && (
            <p className="flex items-start gap-2">
              <Eye aria-hidden className="mt-0.5 size-4.5 shrink-0 text-muted" />
              {i.answer(best, pct(mistake.winBefore))}
            </p>
          )}
          {saveFailed && <p className="text-[0.8125rem] text-accent">{i.saveFailed}</p>}
        </div>

        <div className="flex flex-wrap gap-2">
          {phase.kind === 'result' && phase.verdict.kind === 'wrong' && (
            <Button variant="secondary" onClick={retry}>
              <RotateCcw aria-hidden className="size-4" />
              {i.tryAgain}
            </Button>
          )}
          {(phase.kind === 'move' || (phase.kind === 'result' && phase.verdict.kind === 'wrong')) && (
            <Button variant="secondary" onClick={showAnswer}>
              <Eye aria-hidden className="size-4" />
              {i.showAnswer}
            </Button>
          )}
          {onNext && phase.kind !== 'checking' && (
            <Button variant={done ? 'primary' : 'ghost'} onClick={onNext}>
              {i.next}
              <ArrowRight aria-hidden className="size-4" />
            </Button>
          )}
        </div>
        {!onNext && done && <p className="text-[0.875rem] text-muted">{i.last}</p>}

        <div>
          <Button variant="ghost" size="sm" onClick={onBack}>
            <ArrowLeft aria-hidden className="size-4" />
            {i.back}
          </Button>
        </div>
      </div>
    </section>
  )
}

function Result({
  phase,
  best,
  winBefore,
  pct,
  engineOff,
}: {
  phase: Extract<ExercisePhase, { kind: 'result' }>
  best: string
  winBefore: number
  pct: (win: number) => string
  engineOff: boolean
}) {
  const i = useI18n().t.improve
  const v = phase.verdict
  if (v.kind === 'right')
    return (
      <p className="flex items-start gap-2 font-medium text-win">
        <CheckCircle2 aria-hidden className="mt-0.5 size-4.5 shrink-0" />
        {i.right(phase.san)}
      </p>
    )
  if (v.kind === 'good')
    return (
      <p className="flex items-start gap-2 font-medium text-win">
        <CheckCircle2 aria-hidden className="mt-0.5 size-4.5 shrink-0" />
        {i.good(phase.san, best)}
      </p>
    )
  return (
    <>
      <p className="flex items-start gap-2 font-medium text-loss">
        <XCircle aria-hidden className="mt-0.5 size-4.5 shrink-0" />
        {v.win === null ? i.notBest(phase.san) : i.wrong(phase.san, pct(winBefore), pct(v.win))}
      </p>
      {phase.same && <p className="text-[0.875rem] text-muted">{i.sameAsGame}</p>}
      {v.win === null && phase.withheld && <p className="text-[0.8125rem] text-muted">{i.engineWithheld}</p>}
      {v.win === null && !phase.withheld && engineOff && <p className="text-[0.8125rem] text-muted">{i.engineOff}</p>}
    </>
  )
}
