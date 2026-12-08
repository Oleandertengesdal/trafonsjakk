import type { ReactNode } from 'react'
import { cn } from '../../lib/cn'

/**
 * The top of a page: title, a short line saying what the page is for, and an optional action.
 * `icon` sits in an arched red window, like the avatars and the Trafon facade.
 */
export function PageHeader({
  title,
  description,
  action,
  icon,
}: {
  title: ReactNode
  description?: ReactNode
  action?: ReactNode
  icon?: ReactNode
}) {
  return (
    <div className="mb-6 flex flex-col gap-4 sm:mb-8 sm:flex-row sm:items-end sm:justify-between">
      <div className="flex min-w-0 items-start gap-3.5 sm:gap-4">
        {icon && <WindowIcon className="mt-0.5 sm:mt-1">{icon}</WindowIcon>}
        <div className="min-w-0">
          <h1 className="font-display text-[1.875rem] leading-[1.08] font-bold tracking-[-0.03em] break-words text-balance sm:text-[2.375rem]">{title}</h1>
          {description && <p className="mt-2 max-w-[62ch] text-[0.9375rem] leading-relaxed text-muted text-pretty">{description}</p>}
        </div>
      </div>
      {action && <div className="min-w-0 shrink-0">{action}</div>}
    </div>
  )
}

/** An icon in a small arched window, painted in the facade red. */
export function WindowIcon({ children, className, size = 'md' }: { children: ReactNode; className?: string; size?: 'sm' | 'md' }) {
  return (
    <span
      aria-hidden
      className={cn(
        'inline-flex shrink-0 items-end justify-center rounded-t-full bg-brand text-on-accent shadow-[inset_0_-3px_0_rgb(0_0_0/0.18),inset_0_0_0_2px_color-mix(in_oklab,var(--c-trim)_22%,transparent)]',
        size === 'md' && 'h-12 w-10 rounded-b-[6px] pb-2.5 sm:h-14 sm:w-12 sm:pb-3 [&_svg]:size-5 sm:[&_svg]:size-6',
        size === 'sm' && 'h-9 w-8 rounded-b-[5px] pb-2 [&_svg]:size-4',
        className,
      )}
    >
      {children}
    </span>
  )
}
