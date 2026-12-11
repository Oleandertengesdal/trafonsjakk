// The explore board of a daily game: try moves for both sides from the game position, step back and forth,
// branch off (see chess/explore.ts). Nothing is sent, and there's no engine. Replaces the game board while
// it's open; the line is kept per game and position.
import { lazy, Suspense, useCallback, useEffect, useState } from 'react'
import { ChevronFirst, ChevronLast, ChevronLeft, ChevronRight, RotateCcw, Telescope } from 'lucide-react'
import type { Colour } from '../../api/types'
import {
  explorePosition,
  exploreMoves,
  goTo,
  loadExploration,
  playInExploration,
  saveExploration,
  startExploration,
} from '../../chess/explore'
import { useI18n } from '../../i18n/I18nProvider'
import { cn } from '../../lib/cn'
import { StepKeysHint } from '../chess/StepKeysHint'
import { Button } from '../ui/Button'
import { Skeleton } from '../ui/Skeleton'

const PlayBoard = lazy(() => import('../chess/PlayBoard'))

export interface ExploreBoardProps {
  gameId: number
  /** The game's position now. */
  fen: string
  /** Moves played in the game so far (to number the explored ones). */
  plies: number
  orientation: Colour
  onClose: () => void
}

/** Typing in a field (the chat) mustn't move through the line. */
function typing(e: KeyboardEvent) {
  const el = e.target as HTMLElement | null
  return !!el && (el.tagName === 'INPUT' || el.tagName === 'TEXTAREA' || el.isContentEditable)
}

export function ExploreBoard({ gameId, fen, plies, orientation, onClose }: ExploreBoardProps) {
  const { t } = useI18n()
  const p = t.play
  const v = t.viewer
  const [line, setLine] = useState(() => loadExploration(gameId, fen))
  const shown = explorePosition(line)
  const turn: Colour = shown.fen.split(' ')[1] === 'w' ? 'WHITE' : 'BLACK'
  const movedOn = line.start !== fen
  const moves = exploreMoves(line, plies)

  useEffect(() => saveExploration(gameId, line), [gameId, line])
  // The same function every time, so the board (memo) isn't drawn again when only this page is
  const onMove = useCallback((uci: string) => setLine((l) => playInExploration(l, uci) ?? l), [])

  useEffect(() => {
    const onKey = (e: KeyboardEvent) => {
      if (typing(e) || e.altKey || e.ctrlKey || e.metaKey) return
      const to = { ArrowLeft: line.at - 1, ArrowRight: line.at + 1, Home: 0, End: line.moves.length }[e.key]
      if (to === undefined) return
      e.preventDefault()
      setLine((l) => goTo(l, to))
    }
    window.addEventListener('keydown', onKey)
    return () => window.removeEventListener('keydown', onKey)
  }, [line.at, line.moves.length])

  return (
    <div className="flex flex-col gap-2" data-exploring>
      <div role="status" className="flex items-start gap-2 rounded-control bg-accent-soft px-3 py-2 text-[0.9375rem]">
        <Telescope aria-hidden className="mt-0.5 size-4 shrink-0" />
        <span>{p.exploreHint}</span>
      </div>
      {movedOn && (
        <div className="flex flex-wrap items-center gap-2 rounded-control border border-line px-3 py-2 text-[0.9375rem]">
          <span>{p.exploreMovedOn}</span>
          <Button size="sm" variant="secondary" className="ml-auto" onClick={() => setLine(startExploration(fen))}>
            {p.exploreFromNow}
          </Button>
        </div>
      )}
      <Suspense fallback={<Skeleton className="aspect-square w-full" />}>
        <PlayBoard
          fen={shown.fen}
          orientation={orientation}
          movable={turn}
          lastMove={shown.lastMove}
          onMove={onMove}
        />
      </Suspense>
      <div className="flex flex-wrap items-center justify-between gap-2">
        <div className="flex gap-1">
          <Button variant="secondary" size="sm" aria-label={v.start} title={v.start} aria-keyshortcuts="Home" disabled={line.at === 0} onClick={() => setLine(goTo(line, 0))}>
            <ChevronFirst aria-hidden className="size-4.5" />
          </Button>
          <Button variant="secondary" size="sm" aria-label={v.prev} title={v.prev} aria-keyshortcuts="ArrowLeft" disabled={line.at === 0} onClick={() => setLine(goTo(line, line.at - 1))}>
            <ChevronLeft aria-hidden className="size-4.5" />
          </Button>
          <Button
            variant="secondary"
            size="sm"
            aria-label={v.next}
            title={v.next}
            aria-keyshortcuts="ArrowRight"
            disabled={line.at === line.moves.length}
            onClick={() => setLine(goTo(line, line.at + 1))}
          >
            <ChevronRight aria-hidden className="size-4.5" />
          </Button>
          <Button
            variant="secondary"
            size="sm"
            aria-label={v.end}
            title={v.end}
            aria-keyshortcuts="End"
            disabled={line.at === line.moves.length}
            onClick={() => setLine(goTo(line, line.moves.length))}
          >
            <ChevronLast aria-hidden className="size-4.5" />
          </Button>
          <StepKeysHint className="ml-1.5" />
        </div>
        <div className="flex gap-1">
          <Button variant="ghost" size="sm" onClick={() => setLine(startExploration(fen))} disabled={line.moves.length === 0 && !movedOn}>
            <RotateCcw aria-hidden className="size-4" />
            {p.exploreReset}
          </Button>
          <Button size="sm" onClick={onClose}>
            {p.exploreClose}
          </Button>
        </div>
      </div>
      <ol aria-label={p.exploreLine} className="flex min-h-8 flex-wrap items-center gap-x-1 gap-y-1 text-[0.9375rem]">
        {moves.length === 0 && <li className="text-sm text-muted">{p.exploreEmpty}</li>}
        {moves.map((m) => (
          <li key={m.index} className="flex items-baseline">
            {(m.label.endsWith('.') || m.index === 1) && <span className="mr-0.5 text-sm text-faint tabular-nums">{m.label}</span>}
            <button
              type="button"
              aria-current={m.current || undefined}
              onClick={() => setLine(goTo(line, m.index))}
              className={cn('rounded-[4px] px-1 py-0.5 hover:bg-raised', m.current && 'bg-ink text-page hover:bg-ink')}
            >
              {m.san}
            </button>
          </li>
        ))}
      </ol>
    </div>
  )
}
