import { ChevronLeft } from 'lucide-react'
import { Link } from 'react-router'
import { useI18n } from '../../i18n/I18nProvider'
import { cn } from '../../lib/cn'

/**
 * The way up from a detail page to the list it belongs to ("‹ Tournaments"), always at the top left, always
 * the same look. `compact` is just the chevron (where the board must come first on a phone).
 */
export function BackLink({ to, children, compact, className }: { to: string; children: string; compact?: boolean; className?: string }) {
  const { t } = useI18n()
  return (
    <Link
      to={to}
      aria-label={t.common.backTo(children)}
      className={cn(
        'group inline-flex min-h-11 shrink-0 items-center gap-0.5 self-start rounded-control text-[0.9375rem] font-medium text-muted transition-colors hover:text-accent focus-visible:text-accent',
        compact ? '-ml-2.5 min-w-11 justify-center' : '-my-2 -ml-1.5 pr-2',
        className,
      )}
    >
      <ChevronLeft aria-hidden className="size-4.5 transition-transform group-hover:-translate-x-0.5 motion-reduce:transition-none" />
      {!compact && children}
    </Link>
  )
}
