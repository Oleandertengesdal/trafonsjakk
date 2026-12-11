import { forwardRef, type AnchorHTMLAttributes, type ButtonHTMLAttributes } from 'react'
import { Link, type LinkProps } from 'react-router'
import { Loader2 } from 'lucide-react'
import { cn } from '../../lib/cn'

type Variant = 'primary' | 'secondary' | 'ghost' | 'danger'
type Size = 'sm' | 'md' | 'lg'

const variants: Record<Variant, string> = {
  primary: 'bg-brand text-on-accent shadow-[inset_0_-2px_0_rgb(0_0_0/0.16)] hover:bg-brand-hover',
  secondary: 'bg-surface text-ink border border-line hover:border-faint',
  ghost: 'text-muted hover:text-ink hover:bg-raised',
  danger: 'bg-transparent text-accent border border-accent/45 hover:bg-accent-soft',
}

// While loading, the label turns transparent (so the button keeps its width) and the spinner takes its colour
const spinnerColour: Record<Variant, string> = {
  primary: 'text-on-accent',
  secondary: 'text-ink',
  ghost: 'text-muted',
  danger: 'text-accent',
}

const sizes: Record<Size, string> = {
  sm: 'h-8 px-3 text-sm gap-1.5',
  md: 'h-10 px-4 text-[0.9375rem] gap-2',
  lg: 'h-12 px-5 text-base gap-2',
}

// `tap`: sinks in a little when pressed (index.css); `hit-target`: at least 44 px tall to a finger (WCAG 2.5.8
// asks for 24, Apple's HIG for 44) without changing how it looks
const base =
  'tap hit-target relative inline-flex select-none items-center justify-center whitespace-nowrap rounded-control font-medium disabled:cursor-not-allowed disabled:not-aria-busy:opacity-50 aria-busy:cursor-progress'

function buttonClass(variant: Variant = 'primary', size: Size = 'md', className?: string) {
  return cn(base, variants[variant], sizes[size], className)
}

/** A router link that looks like a button (never nest a <button> inside a link). */
export function ButtonLink({ variant, size, className, ...rest }: LinkProps & { variant?: Variant; size?: Size }) {
  return <Link className={buttonClass(variant, size, className)} {...rest} />
}

/** A plain link (full page load) that looks like a button: for places without a router, like the crash page. */
export function ButtonAnchor({ variant, size, className, ...rest }: AnchorHTMLAttributes<HTMLAnchorElement> & { variant?: Variant; size?: Size }) {
  return <a className={buttonClass(variant, size, className)} {...rest} />
}

export interface ButtonProps extends ButtonHTMLAttributes<HTMLButtonElement> {
  variant?: Variant
  size?: Size
  loading?: boolean
}

/**
 * A button. `loading`: busy with what it started; it can't be pressed again (and keeps focus), says so to screen readers
 * (aria-busy) and shows a spinner in place of its label, keeping its width so nothing around it moves.
 */
export const Button = forwardRef<HTMLButtonElement, ButtonProps>(function Button(
  { variant = 'primary', size = 'md', loading, disabled, className, children, onClick, ...rest },
  ref,
) {
  // While loading it is aria-disabled rather than disabled: a disabled button would drop keyboard focus to
  // <body> the moment it starts working. Presses (and form submits) are swallowed instead.
  return (
    <button
      ref={ref}
      disabled={disabled}
      aria-disabled={loading || undefined}
      aria-busy={loading || undefined}
      onClick={(e) => {
        if (loading) {
          e.preventDefault()
          return
        }
        onClick?.(e)
      }}
      className={buttonClass(variant, size, cn(loading && 'cursor-progress text-transparent! [&>:not([data-spinner])]:opacity-0', className))}
      {...rest}
    >
      {loading && (
        <span aria-hidden data-spinner className={cn('absolute inset-0 grid place-items-center', spinnerColour[variant])}>
          <Loader2 className="size-4 animate-spin" />
        </span>
      )}
      {children}
    </button>
  )
})
