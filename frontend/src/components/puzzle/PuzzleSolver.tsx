// One puzzle to solve, with the panel beside the board: whose move it is, how your moves went, Hint,
// Show solution, Try again and Next, and after it the rating change and what the puzzle was about.
// Used by the rated trainer and the daily puzzle; give it a `key` per puzzle.
//
// Rated: only your first try is reported, once. A hint makes it count as missed even when you then
// solve it (as on chess.com: otherwise a hint would be free rating); Show solution is giving up, also
// a miss. Try again is practice and is never reported.
import { useEffect, useEffectEvent, useState, type ReactNode } from 'react'
import { ArrowRight, Eye, Lightbulb, RotateCcw } from 'lucide-react'
import type { Puzzle, PuzzleAttemptResult } from '../../api/types'
import type { PuzzleState } from '../../chess/puzzle'
import { useI18n } from '../../i18n/I18nProvider'
import { Button } from '../ui/Button'
import { Panel } from '../ui/Panel'
import { BoardCell, PanelCell } from './PuzzleGrid'
import { PuzzleBoard } from './PuzzleBoard'
import { PuzzleOutcome } from './PuzzleOutcome'
import { PuzzleStatus, type Feedback } from './PuzzleStatus'
import { puzzleSide } from './puzzleText'
import { useReportAttempt } from './useReportAttempt'

export interface PuzzleSolverProps {
  puzzle: Puzzle
  /** Report the first try (the rated trainer, the daily puzzle before you've done it). */
  rated: boolean
  /** Shows Next (also Enter or →) once the puzzle is over. */
  onNext?: () => void
  /** The answer to the reported try. */
  onReported?: (result: PuzzleAttemptResult) => void
  /** A line at the top of the panel (e.g. that this try doesn't count). */
  note?: ReactNode
}

/** Keys that mean "next" unless you're in a control that uses them itself. */
function isNextKey(e: KeyboardEvent) {
  if (e.key !== 'Enter' && e.key !== 'ArrowRight') return false
  if (e.altKey || e.ctrlKey || e.metaKey || e.shiftKey || e.defaultPrevented) return false
  const el = e.target instanceof HTMLElement ? e.target : null
  if (el?.closest('input, select, textarea, [contenteditable="true"], [role="slider"]')) return false
  // Enter on a button or a link is that button's or link's
  if (e.key === 'Enter' && el?.closest('button, a')) return false
  return true
}

/** The server keeps at most an hour per try (a puzzle left open overnight). */
const MAX_SECONDS = 3600

export function PuzzleSolver({ puzzle, rated, onNext, onReported, note }: PuzzleSolverProps) {
  const p = useI18n().t.puzzles
  const report = useReportAttempt()
  const [startedAt] = useState(() => Date.now())
  // Tries: 0 is the first (the one that counts), then practice
  const [tries, setTries] = useState(0)
  const [hint, setHint] = useState(false)
  const [hintUsed, setHintUsed] = useState(false)
  const [solution, setSolution] = useState(false)
  const [feedback, setFeedback] = useState<Feedback>('find')
  const [reported, setReported] = useState(false)
  // Next waits until the try is saved: asked for sooner, the server would hand out this puzzle again
  const [saving, setSaving] = useState(false)
  const [outcome, setOutcome] = useState<PuzzleAttemptResult | null>(null)
  const over = feedback === 'solved' || feedback === 'failed' || feedback === 'gaveUp'
  const practice = !rated || tries > 0

  function finish(solved: boolean) {
    if (practice || reported) return
    setReported(true)
    setSaving(true)
    const seconds = Math.min(MAX_SECONDS, Math.round((Date.now() - startedAt) / 1000))
    void report(puzzle.id, solved && !hintUsed, seconds).then((res) => {
      setSaving(false)
      if (!res) return
      setOutcome(res)
      onReported?.(res)
    })
  }

  function onChange(s: PuzzleState) {
    if (s.status === 'playing') setFeedback(s.next > 1 || s.reply ? 'good' : 'find')
  }

  function onResult(result: 'solved' | 'failed') {
    setFeedback(result)
    finish(result === 'solved')
  }

  function giveUp() {
    setSolution(true)
    if (!over) {
      setFeedback('gaveUp')
      finish(false)
    }
  }

  function retry() {
    setTries((n) => n + 1)
    setHint(false)
    setSolution(false)
    setFeedback('find')
  }

  const next = useEffectEvent(() => onNext?.())
  useEffect(() => {
    if (!over || !onNext) return
    const onKey = (e: KeyboardEvent) => {
      if (!isNextKey(e) || saving) return
      e.preventDefault()
      next()
    }
    window.addEventListener('keydown', onKey)
    return () => window.removeEventListener('keydown', onKey)
  }, [over, onNext, saving])

  const side = puzzleSide(puzzle)
  const hintNote = hint && !over && !practice
  return (
    <>
      <BoardCell>
        <PuzzleBoard
          key={`${puzzle.id}-${tries}`}
          fen={puzzle.fen}
          moves={puzzle.moves}
          hint={hint}
          showSolution={solution}
          onResult={onResult}
          onChange={onChange}
        />
      </BoardCell>
      <PanelCell>
        <Panel>
          <div className="flex flex-col gap-4 p-5">
            <PuzzleStatus side={side} feedback={feedback} withHint={hintUsed && tries === 0} />
            {(note || (rated && tries > 0) || hintNote) && (
              <div className="flex flex-col gap-1 text-[0.9375rem] text-muted">
                {note}
                {rated && tries > 0 && <p>{p.practice}</p>}
                {hintNote && <p>{p.hintNote}</p>}
              </div>
            )}
            <div className="flex flex-wrap gap-2">
              {over ? (
                <>
                  {onNext && (
                    <Button onClick={onNext} title={p.nextKeys} loading={saving}>
                      {p.next}
                      <ArrowRight aria-hidden className="size-4" />
                    </Button>
                  )}
                  <Button variant="secondary" onClick={retry}>
                    <RotateCcw aria-hidden className="size-4" />
                    {p.retry}
                  </Button>
                  {feedback === 'failed' && !solution && (
                    <Button variant="ghost" onClick={giveUp}>
                      <Eye aria-hidden className="size-4" />
                      {p.showSolution}
                    </Button>
                  )}
                </>
              ) : (
                <>
                  <Button
                    variant="secondary"
                    onClick={() => {
                      setHint(true)
                      if (tries === 0) setHintUsed(true)
                    }}
                    disabled={hint}
                  >
                    <Lightbulb aria-hidden className="size-4" />
                    {p.hint}
                  </Button>
                  <Button variant="ghost" onClick={giveUp}>
                    <Eye aria-hidden className="size-4" />
                    {p.showSolution}
                  </Button>
                </>
              )}
            </div>
            {over && onNext && <p className="hidden text-sm text-faint sm:block">{p.nextKeys}</p>}
            {over && <PuzzleOutcome puzzle={puzzle} result={outcome} />}
          </div>
        </Panel>
      </PanelCell>
    </>
  )
}
