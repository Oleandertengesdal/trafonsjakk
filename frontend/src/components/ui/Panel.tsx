import type { HTMLAttributes, ReactNode } from 'react'
import { cn } from '../../lib/cn'

/** The basic surface. `title` renders a small heading row with optional action on the right. */
export function Panel({
  title,
  action,
  className,
  children,
  ...rest
}: Omit<HTMLAttributes<HTMLElement>, 'title'> & { title?: ReactNode; action?: ReactNode }) {
  return (
    <section className={cn('overflow-hidden rounded-panel border border-line bg-surface shadow-panel', className)} {...rest}>
      {(title || action) && (
        <header className="flex flex-wrap items-center justify-between gap-x-3 gap-y-1 px-5 pt-4 pb-1.5">
          {title && (
            <h2 className="flex min-w-0 items-center gap-2 font-display text-[1.0625rem] font-semibold tracking-[-0.01em]">
              <span className="min-w-0 break-words">{title}</span>
            </h2>
          )}
          {action}
        </header>
      )}
      {children}
    </section>
  )
}

