import type { ReactNode } from 'react'
import { cn } from '../../lib/cn'

/**
 * One number with a label over it and a line under it, as a quiet tile. Goes inside a <dl>.
 * `children` sit under the value (a sparkline, a strip of results).
 */
export function StatTile({
  label,
  value,
  sub,
  valueClassName,
  size = 'md',
  children,
  className,
}: {
  label: ReactNode
  value: ReactNode
  sub?: ReactNode
  valueClassName?: string
  size?: 'md' | 'lg'
  children?: ReactNode
  className?: string
}) {
  return (
    <div className={cn('flex min-w-0 flex-col rounded-control bg-raised/50 px-3.5 py-3 ring-1 ring-line/80 ring-inset', className)}>
      <dt className="text-[0.8125rem] text-muted">{label}</dt>
      <dd
        className={cn(
          'mt-0.5 font-display tabular-nums [overflow-wrap:anywhere]',
          size === 'lg' ? 'text-[2rem] leading-none font-bold tracking-[-0.03em]' : 'text-2xl leading-tight font-semibold',
          valueClassName,
        )}
      >{value}</dd>
      {children && <dd className="mt-1.5">{children}</dd>}
      {sub && <dd className="mt-auto pt-1 text-[0.8125rem] text-muted">{sub}</dd>}
    </div>
  )
}
