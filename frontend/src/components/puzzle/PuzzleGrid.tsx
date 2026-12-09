import type { ReactNode } from 'react'
import { Skeleton } from '../ui/Skeleton'

/**
 * The layout of a puzzle page: the board, the panel about the puzzle right of it (below it on a phone),
 * and more panels under that. `children` is the board and the panel (a PuzzleSolver, or placeholders);
 * `side` stays mounted while the puzzle changes, so a focused control in it keeps its focus.
 */
export function PuzzleGrid({ children, side }: { children: ReactNode; side?: ReactNode }) {
  return (
    <div className="grid grid-cols-1 items-start gap-x-6 gap-y-5 lg:grid-cols-[minmax(0,36rem)_minmax(0,1fr)] lg:grid-rows-[auto_1fr]">
      {children}
      {side && <div className="flex min-w-0 flex-col gap-5 lg:col-start-2">{side}</div>}
    </div>
  )
}

/** The board's cell in a PuzzleGrid. */
export function BoardCell({ children }: { children: ReactNode }) {
  return <div className="min-w-0 lg:row-span-2">{children}</div>
}

/** The puzzle panel's cell in a PuzzleGrid. */
export function PanelCell({ children }: { children: ReactNode }) {
  return <div className="min-w-0 lg:col-start-2">{children}</div>
}

/** While a puzzle loads: the same shapes, so nothing jumps when it arrives. */
export function PuzzlePlaceholder({ panel }: { panel?: ReactNode }) {
  return (
    <>
      <BoardCell>
        <Skeleton className="aspect-square w-full" />
      </BoardCell>
      <PanelCell>{panel ?? <Skeleton className="h-40 w-full rounded-panel" />}</PanelCell>
    </>
  )
}
