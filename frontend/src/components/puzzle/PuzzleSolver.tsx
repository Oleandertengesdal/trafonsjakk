// One puzzle to solve: the board, and under it (beside it on a wide screen) the status that says what's
// going on, one row of buttons, and what the puzzle was about once it's over. Used by the rated trainer
// and the daily puzzle; give it a `key` per puzzle.
//
// A wrong move is shown on the board and Try again takes back only that move: your earlier moves and the
// opponent's replies stay. Rated: what counts is decided once, by the first wrong move, hint or look at
// the solution (a miss), or by solving it cleanly, and reported then (the server rates only a first try
// at a puzzle); everything after that is practice and is never reported.
import { useEffect, useEffectEvent, useState, type ReactNode } from 'react'
import { ArrowRight, Eye, Lightbulb, RotateCcw, Search } from 'lucide-react'
import type { Puzzle, PuzzleAttemptResult } from '../../api/types'
import { solutionDone, type SolverAction, type Verdict } from '../../chess/puzzle'
import { useI18n } from '../../i18n/I18nProvider'
import { Button, ButtonAnchor, ButtonLink } from '../ui/Button'
import { Panel } from '../ui/Panel'
import { BoardCell, PanelCell } from './PuzzleGrid'
import { PuzzleBoardView } from './PuzzleBoard'
import { PuzzleOutcome } from './PuzzleOutcome'
import { PuzzleStatus, RatingChange, type StatusKind } from './PuzzleStatus'
import { lichessAnalysisUrl } from './puzzleText'
import { puzzleStartFen, usePuzzle } from './usePuzzle'
import { useReportAttempt } from './useReportAttempt'

export interface PuzzleSolverProps {
  puzzle: Puzzle
  /** Report the try that counts (the rated trainer, the daily puzzle before you've done it). */
  rated: boolean
  /** Shows Next (also Enter or →) once the puzzle is over. */
  onNext?: () => void
  /** Instead of Next: a link on once it's over (the daily puzzle: to the trainer). */
  moreTo?: string
  /** The answer to the reported try. */
  onReported?: (result: PuzzleAttemptResult) => void
  /** A line under the status (e.g. that this try doesn't count). */
  note?: ReactNode
}

/** Whether a key press is ours: not typed into a field, not with a modifier, not already handled. */
function isOurKey(e: KeyboardEvent) {
  if (e.altKey || e.ctrlKey || e.metaKey || e.defaultPrevented) return false
  const el = e.target instanceof HTMLElement ? e.target : null
  if (el?.closest('input, select, textarea, [contenteditable="true"], [role="slider"]')) return false
  // Enter on a button or a link is that button's or link's
  if (e.key === 'Enter' && el?.closest('button, a')) return false
  return true
}

/** The server keeps at most an hour per try (a puzzle left open overnight). */
const MAX_SECONDS = 3600

export function PuzzleSolver({ puzzle, rated, onNext, moreTo, onReported, note }: PuzzleSolverProps) {
  const p = useI18n().t.puzzles
  const report = useReportAttempt()
  const game = usePuzzle({ fen: puzzle.fen, moves: puzzle.moves })
  const { state } = game
  const [startedAt] = useState(() => Date.now())
  // The try that counts: being saved, and the answer
  const [saving, setSaving] = useState(false)
  const [outcome, setOutcome] = useState<PuzzleAttemptResult | null>(null)
  // Next was asked for while saving: it goes on once saved (sooner, the server would hand this one out again)
  const [leaving, setLeaving] = useState(false)

  const over = state.phase === 'solved' || solutionDone(state)

  function decide(verdict: Verdict) {
    if (!rated) return
    setSaving(true)
    const seconds = Math.min(MAX_SECONDS, Math.round((Date.now() - startedAt) / 1000))
    void report(puzzle.id, verdict === 'solved', seconds).then((res) => {
      setSaving(false)
      if (!res) return
      setOutcome(res)
      onReported?.(res)
    })
  }

  function act(action: SolverAction) {
    const before = state.verdict
    const next = game.act(action)
    if (before === null && next.verdict !== null) decide(next.verdict)
  }

  function goNext() {
    if (!onNext) return
    if (saving) setLeaving(true)
    else onNext()
  }

  const leave = useEffectEvent(() => onNext?.())
  useEffect(() => {
    if (leaving && !saving) leave()
  }, [leaving, saving])

  const waiting = state.board.reply !== null || game.intro
  const keys = useEffectEvent((e: KeyboardEvent) => {
    if (!isOurKey(e)) return
    if (state.phase === 'mistake' && e.key === 'Enter') {
      e.preventDefault()
      act({ type: 'retry' })
    } else if (over && onNext && (e.key === 'Enter' || e.key === 'ArrowRight') && !e.shiftKey) {
      e.preventDefault()
      goNext()
    } else if (state.phase === 'playing' && !waiting && state.hintLevel < 2 && (e.key === 'h' || e.key === 'H')) {
      // Same rule as the Hint button: not while the opponent's move is still coming (it would cost a rated miss)
      e.preventDefault()
      act({ type: 'hint' })
    }
  })
  useEffect(() => {
    const onKey = (e: KeyboardEvent) => keys(e)
    window.addEventListener('keydown', onKey)
    return () => window.removeEventListener('keydown', onKey)
  }, [])

  const side = state.colour
  const kind: StatusKind =
    state.phase === 'mistake' ? 'mistake' : state.phase === 'solved' ? 'solved' : state.phase === 'solution' ? 'solution' : state.found > 0 ? 'good' : 'find'
  const detail = {
    find: p.find[side],
    good: p.findNext[side],
    mistake: p.onlyThatMove,
    solved: state.mistakes > 0 ? p.solvedAfter(state.mistakes) : state.verdict === 'missed' ? p.solvedWithHint : p.solvedClean,
    solution: solutionDone(state) ? p.solutionShown : p.solutionPlaying,
  }[kind]

  // The rating line: what counts, and once it's decided what it did
  const meta = !rated ? (
    note && <div className="flex flex-col gap-0.5">{note}</div>
  ) : outcome && !outcome.rated ? (
    p.notRated
  ) : state.verdict === null ? (
    p.ratedRule
  ) : (
    <>
      {state.verdict === 'missed' && <span>{p.noLongerRated}</span>}
      {outcome && <RatingChange result={outcome} />}
    </>
  )

  const analyse = lichessAnalysisUrl(puzzleStartFen(puzzle.fen, puzzle.moves), side)

  return (
    <>
      <BoardCell>
        <PuzzleBoardView
          view={game.view}
          orientation={side}
          phase={state.phase}
          onMove={(uci) => act({ type: 'move', uci })}
          onShown={game.onBoardShown}
        />
      </BoardCell>
      <PanelCell>
        <Panel>
          <div className="flex flex-col gap-4 p-4 sm:p-5">
            <PuzzleStatus kind={kind} side={side} detail={detail} />
            <div className="flex min-h-6 flex-wrap items-baseline gap-x-2 text-sm text-muted sm:text-[0.9375rem]" data-rating-line>
              {meta}
            </div>
            {/* Always two buttons: the way out on the left, the thing to do next on the right (under your thumb) */}
            <div className="grid grid-cols-2 gap-2">
              {over ? (
                <>
                  <ButtonAnchor key="analyse" variant="secondary" href={analyse} target="_blank" rel="noreferrer" title={p.analyseTitle}>
                    <Search aria-hidden className="size-4 shrink-0" />
                    {p.analyse}
                  </ButtonAnchor>
                  {onNext ? (
                    <Button key="next" onClick={goNext} loading={leaving} title={p.nextKeys} aria-keyshortcuts="Enter ArrowRight">
                      {p.next}
                      <ArrowRight aria-hidden className="size-4 shrink-0" />
                    </Button>
                  ) : moreTo ? (
                    <ButtonLink key="more" to={moreTo}>
                      {p.morePuzzles}
                      <ArrowRight aria-hidden className="size-4 shrink-0" />
                    </ButtonLink>
                  ) : (
                    <span />
                  )}
                </>
              ) : state.phase === 'mistake' ? (
                <>
                  <Button key="solution" variant="ghost" onClick={() => act({ type: 'showSolution' })}>
                    <Eye aria-hidden className="size-4 shrink-0" />
                    {p.showSolution}
                  </Button>
                  <Button key="retry" onClick={() => act({ type: 'retry' })} title={p.retryKeys} aria-keyshortcuts="Enter">
                    <RotateCcw aria-hidden className="size-4 shrink-0" />
                    {p.retry}
                  </Button>
                </>
              ) : (
                <>
                  <Button key="solution" variant="ghost" onClick={() => act({ type: 'showSolution' })} disabled={state.phase === 'solution'}>
                    <Eye aria-hidden className="size-4 shrink-0" />
                    {p.showSolution}
                  </Button>
                  <Button
                    key="hint"
                    variant="secondary"
                    onClick={() => act({ type: 'hint' })}
                    disabled={state.phase !== 'playing' || state.hintLevel >= 2 || waiting}
                    title={p.hintKeys}
                    aria-keyshortcuts="H"
                  >
                    <Lightbulb aria-hidden className="size-4 shrink-0" />
                    {state.hintLevel === 0 ? p.hint : p.hintMore}
                  </Button>
                </>
              )}
            </div>
            <p className="hidden min-h-5 text-sm text-faint sm:block">
              {over ? (onNext ? p.nextKeys : null) : state.phase === 'mistake' ? p.retryKeys : state.phase === 'playing' ? p.hintKeys : null}
            </p>
            {over && <PuzzleOutcome puzzle={puzzle} />}
          </div>
        </Panel>
      </PanelCell>
    </>
  )
}
