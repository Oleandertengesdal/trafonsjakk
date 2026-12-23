import type { ReactNode } from 'react'

/** Nothing here yet: an icon, one line on what this is, and the way to fill it. */
export function EmptyState({ icon, title, children, action }: { icon?: ReactNode; title: string; children?: ReactNode; action?: ReactNode }) {
  return (
    <div className="flex flex-col items-center px-6 py-8 text-center sm:py-10">
      {icon && (
        <span
          aria-hidden
          className="mb-3 text-accent [&_svg]:size-7 [&_svg]:stroke-[1.5]"
        >
          {icon}
        </span>
      )}
      <p className="font-display text-[1.0625rem] font-semibold text-balance">{title}</p>
      {children && <p className="mt-1.5 max-w-sm text-[0.9375rem] text-muted text-pretty">{children}</p>}
      {action && <div className="mt-5">{action}</div>}
    </div>
  )
}
