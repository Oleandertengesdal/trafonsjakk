import type { ReactNode } from 'react'

/** Nothing here yet: an icon in an arched window, one line on what this is, and the way to fill it. */
export function EmptyState({ icon, title, children, action }: { icon?: ReactNode; title: string; children?: ReactNode; action?: ReactNode }) {
  return (
    <div className="flex flex-col items-center px-6 py-10 text-center sm:py-12">
      {icon && (
        <span
          aria-hidden
          className="mb-4 inline-flex h-14 w-12 items-end justify-center rounded-t-full rounded-b-[7px] bg-accent-soft pb-3 text-accent ring-1 ring-accent/15 ring-inset [&_svg]:size-6"
        >
          {icon}
        </span>
      )}
      <p className="font-display text-lg font-semibold text-balance">{title}</p>
      {children && <p className="mt-1.5 max-w-sm text-[0.9375rem] text-muted text-pretty">{children}</p>}
      {action && <div className="mt-5">{action}</div>}
    </div>
  )
}
