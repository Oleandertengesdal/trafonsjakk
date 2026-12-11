import type { ReactNode } from 'react'
import type { UseQueryResult } from '@tanstack/react-query'
import { isNotFound } from '../../api/client'
import { useI18n } from '../../i18n/I18nProvider'
import { cn } from '../../lib/cn'
import { ErrorNotice } from '../ui/ErrorNotice'
import { Panel } from '../ui/Panel'
import { Skeleton, SkeletonRows } from '../ui/Skeleton'

// The same four states on every page that loads something, in the same order:
//   loading  → a skeleton shaped like what's coming (never a spinner, never an empty list)
//   error    → what happened in plain words + Try again (ErrorNotice)
//   empty    → an EmptyState: icon, one sentence, the action that fills it
//   data     → the content
// A failed background refetch keeps showing the data we have (the offline banner says why).

type Query<T> = Pick<UseQueryResult<T>, 'data' | 'error' | 'isPending' | 'isError' | 'refetch'>

export interface QueryStateOptions<T> {
  /** Shown while loading. Default: list rows. */
  skeleton?: ReactNode
  /** True when there's nothing to show. */
  isEmpty?: (data: T) => boolean
  /** Shown when `isEmpty`: an EmptyState. */
  empty?: ReactNode
  /** Shown instead of the error when the server says it doesn't exist (a NotFoundPage). */
  notFound?: ReactNode
}

/**
 * Early-return form for whole pages: `const state = queryFallback(q, {...}); if (state) return state`.
 * Null once there's data to show (and it isn't empty).
 */
// eslint-disable-next-line react-refresh/only-export-components
export function queryFallback<T>(query: Query<T>, options: QueryStateOptions<T> & { panel?: boolean } = {}): ReactNode | null {
  const { skeleton = <SkeletonRows />, isEmpty, empty, notFound, panel = true } = options
  if (query.isPending) return skeleton
  if (query.data === undefined) {
    if (notFound && isNotFound(query.error)) return notFound
    const notice = <ErrorNotice error={query.error} onRetry={() => void query.refetch()} />
    return panel ? <Panel>{notice}</Panel> : notice
  }
  if (isEmpty?.(query.data) && empty !== undefined) return empty
  return null
}

/** Inline form, for a list inside a panel: `<QueryState query={q} empty={…}>{(data) => …}</QueryState>`. */
export function QueryState<T>({
  query,
  children,
  ...options
}: QueryStateOptions<T> & { query: Query<T>; children: (data: T) => ReactNode }) {
  const fallback = queryFallback(query, { ...options, panel: false })
  if (fallback !== null) return <>{fallback}</>
  return <>{children(query.data as T)}</>
}

/** A page header still loading: the arched icon, the title and a line under it. */
export function HeaderSkeleton({ className }: { className?: string }) {
  return (
    <div aria-hidden className={cn('mb-6 flex items-start gap-3.5 sm:mb-8 sm:gap-4', className)}>
      <Skeleton className="h-12 w-10 rounded-t-full rounded-b-[6px] sm:h-14 sm:w-12" />
      <div className="flex flex-1 flex-col gap-3 pt-1">
        <Skeleton className="h-8 w-3/5 max-w-72" />
        <Skeleton className="h-4 w-4/5 max-w-md" />
      </div>
    </div>
  )
}

/** A detail page loading: header and a panel or two of rows. */
export function DetailSkeleton({ panels = 1 }: { panels?: number }) {
  const { t } = useI18n()
  return (
    <div role="status" aria-label={t.common.loading} className="flex flex-col gap-6">
      <Skeleton className="h-5 w-24" />
      <HeaderSkeleton className="mb-0 sm:mb-0" />
      {Array.from({ length: panels }, (_, i) => (
        <Panel key={i}>
          <SkeletonRows rows={i === 0 ? 5 : 3} />
        </Panel>
      ))}
    </div>
  )
}

/** A game loading: the two players either side of the result, then the board. */
export function GameSkeleton({ board = true }: { board?: boolean }) {
  const { t } = useI18n()
  const side = (
    <div className="flex flex-col items-center gap-2.5">
      <Skeleton className="h-16 w-14 rounded-t-full rounded-b-[7px]" />
      <Skeleton className="h-4 w-24" />
      <Skeleton className="h-3 w-16" />
    </div>
  )
  return (
    <div role="status" aria-label={t.common.loading} className="mx-auto flex w-full max-w-3xl flex-col gap-6">
      <Skeleton className="h-5 w-24" />
      <div className="grid grid-cols-[1fr_auto_1fr] items-center gap-4 rounded-t-[2.5rem] rounded-b-panel border border-line bg-surface px-3 py-8 shadow-panel">
        {side}
        <Skeleton className="h-10 w-16" />
        {side}
      </div>
      {board && <Skeleton className="aspect-square w-full max-w-[36rem] self-center rounded-panel" />}
    </div>
  )
}

/** A board page loading (online and live games): a title line, the board and the panel beside it. */
export function BoardSkeleton() {
  const { t } = useI18n()
  return (
    <div role="status" aria-label={t.common.loading} className="flex flex-col gap-6">
      <Skeleton className="h-6 w-56" />
      <div className="grid grid-cols-1 items-start gap-6 lg:grid-cols-[minmax(0,36rem)_minmax(0,1fr)]">
        <div className="flex flex-col gap-2">
          <Skeleton className="h-14 rounded-control" />
          <Skeleton className="aspect-square w-full rounded-panel" />
          <Skeleton className="h-14 rounded-control" />
        </div>
        <Skeleton className="hidden h-64 rounded-panel lg:block" />
      </div>
    </div>
  )
}
