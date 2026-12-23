import type { ReactNode } from 'react'

/**
 * The top of a page: title, a short line saying what the page is for, and an optional action.
 */
export function PageHeader({
  title,
  description,
  action,
}: {
  title: ReactNode
  description?: ReactNode
  action?: ReactNode
}) {
  return (
    <div className="mb-5 flex flex-col gap-4 sm:mb-6 sm:flex-row sm:gap-8 sm:items-start sm:justify-between [.gap-6>&]:mb-0">
      <div className="min-w-0">
        <h1 className="font-display text-[1.875rem] leading-[1.1] font-extrabold tracking-[-0.025em] break-words text-balance sm:text-[2.375rem]">{title}</h1>
        {description && <p className="mt-1.5 max-w-[68ch] text-[0.9375rem] leading-relaxed text-muted text-pretty">{description}</p>}
      </div>
      {action && <div className="min-w-0 shrink-0">{action}</div>}
    </div>
  )
}
