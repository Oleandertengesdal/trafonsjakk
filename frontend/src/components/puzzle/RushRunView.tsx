// A Puzzle Rush run being played: the clock (not in survival), your score and lives, and the puzzles one
// after another. A wrong move is a strike and it's straight on to the next; the run ends when the time is
// up, on the last strike, when you stop, or (rarely) when the puzzles run out.
import { useEffect, useEffectEvent, useId, useRef, useState } from 'react'
import { Heart, Square } from 'lucide-react'
import type { RushRun } from '../../api/types'
import { useI18n } from '../../i18n/I18nProvider'
import { cn } from '../../lib/cn'
import { Button } from '../ui/Button'
import { PuzzleBoard } from './PuzzleBoard'
import { SideSwatch } from './PuzzleStatus'
import { formatSeconds, puzzleSide } from './puzzleText'
import { RushStrip, type RushEnd, type RushTry } from './RushStrip'

/** Snappier than the trainer: the reply comes quickly, and the next puzzle right after a result. */
const REPLY_MS = 150
const NEXT_MS = 250

export function RushRunView({ run, onEnd }: { run: RushRun; onEnd: (tries: RushTry[], reason: RushEnd) => void }) {
  const p = useI18n().t.puzzles
  const scoreId = useId()
  // The clock runs from when the run is on the screen (not the server's start: phones' clocks differ)
  const [startedAt] = useState(() => Date.now())
  const [now, setNow] = useState(startedAt)
  const [tries, setTries] = useState<RushTry[]>([])
  const [index, setIndex] = useState(0)
  const [stopped, setStopped] = useState(false)

  const limitMs = run.seconds === null ? null : run.seconds * 1000
  const leftMs = limitMs === null ? null : Math.max(0, limitMs - (now - startedAt))
  const misses = tries.filter((x) => !x.solved).length
  const score = tries.length - misses
  const reason: RushEnd | null = stopped
    ? 'stopped'
    : misses >= run.lives
      ? 'strikes'
      : leftMs === 0
        ? 'time'
        : index >= run.puzzles.length
          ? 'all'
          : null

  useEffect(() => {
    if (limitMs === null || reason) return
    const timer = window.setInterval(() => setNow(Date.now()), 200)
    return () => window.clearInterval(timer)
  }, [limitMs, reason])

  const ended = useRef(false)
  const end = useEffectEvent((r: RushEnd) => {
    if (ended.current) return
    ended.current = true
    onEnd(tries, r)
  })
  useEffect(() => {
    if (reason) end(reason)
  }, [reason])

  const advance = useRef(0)
  useEffect(() => () => window.clearTimeout(advance.current), [])
  function onResult(id: string, result: 'solved' | 'failed') {
    setTries((xs) => [...xs, { id, solved: result === 'solved' }])
    advance.current = window.setTimeout(() => setIndex((i) => i + 1), NEXT_MS)
  }

  const puzzle = run.puzzles[Math.min(index, run.puzzles.length - 1)]
  const side = puzzleSide(puzzle)
  const livesLeft = Math.max(0, run.lives - misses)
  const low = leftMs !== null && leftMs < 10_000

  return (
    <div className="grid grid-cols-1 items-start gap-x-6 gap-y-4 lg:grid-cols-[minmax(0,36rem)_minmax(0,1fr)]">
      <div className="flex min-w-0 flex-col gap-3">
        <div className="grid grid-cols-3 items-center gap-2 rounded-panel border border-line bg-surface px-4 py-2.5">
          {leftMs !== null ? (
            <span
              role="timer"
              aria-label={p.timeLeft}
              className={cn('w-fit rounded-md px-2 py-0.5 font-display text-2xl font-semibold tabular-nums', low ? 'bg-loss text-on-accent' : 'bg-ink text-page')}
            >
              {formatSeconds(Math.ceil(leftMs / 1000))}
            </span>
          ) : (
            <span className="text-sm font-medium text-muted">{p.modes.SURVIVAL}</span>
          )}
          <div role="group" aria-labelledby={scoreId} className="flex flex-col items-center">
            <span id={scoreId} className="text-[0.75rem] text-muted">
              {p.score}
            </span>
            <span key={score} className="rise font-display text-3xl leading-none font-bold tabular-nums">
              {score}
            </span>
          </div>
          <span role="img" aria-label={p.lives(livesLeft)} className="flex justify-end gap-1">
            {Array.from({ length: run.lives }, (_, i) => (
              <Heart
                key={i}
                aria-hidden
                className={cn('size-5 transition-colors', i < livesLeft ? 'fill-accent text-accent' : 'text-faint/50')}
              />
            ))}
          </span>
        </div>
        <p aria-live="polite" className="flex items-center gap-2 font-medium">
          <SideSwatch side={side} />
          {p.find[side]}
        </p>
        <div data-rush-puzzle={puzzle.id}>
          <PuzzleBoard
            key={`${index}-${puzzle.id}`}
            fen={puzzle.fen}
            moves={puzzle.moves}
            replyMs={REPLY_MS}
            onResult={(result) => onResult(puzzle.id, result)}
          />
        </div>
      </div>
      <div className="flex flex-col gap-4 rounded-panel border border-line bg-surface p-5">
        <RushStrip tries={tries} />
        <Button variant="secondary" className="w-fit" onClick={() => setStopped(true)}>
          <Square aria-hidden className="size-3.5" />
          {p.stop}
        </Button>
      </div>
    </div>
  )
}
