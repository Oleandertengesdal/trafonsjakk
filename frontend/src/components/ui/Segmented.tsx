import { useId, type ReactNode } from 'react'
import { cn } from '../../lib/cn'

/** Radio group styled as a segmented control. */
export function Segmented<T extends string>({
  label,
  value,
  onChange,
  options,
  hideLabel,
}: {
  label: string
  /** Keep the label for screen readers only (when a heading right above already says it). */
  hideLabel?: boolean
  value: T
  onChange: (v: T) => void
  options: { value: T; label: ReactNode; hint?: string }[]
}) {
  const name = useId()
  // Three or more choices with a line of explanation each don't fit side by side on a phone: stack them
  const stack = options.length > 2 && options.some((o) => o.hint)
  // Side by side, the choices are equal columns, so one red thumb can slide under the chosen one
  // (transform only, --dur-base). Stacked, the chosen one is simply filled.
  const index = options.findIndex((o) => o.value === value)
  const n = options.length
  return (
    <fieldset className="flex flex-col gap-1.5">
      <legend className={cn('mb-1.5 text-sm font-medium', hideLabel && 'sr-only')}>{label}</legend>
      <div
        className={cn(
          'relative grid gap-1 rounded-control border border-line bg-surface p-1',
          stack ? 'grid-cols-1 sm:auto-cols-fr sm:grid-flow-col sm:grid-cols-none' : 'auto-cols-fr grid-flow-col',
        )}
      >
        {!stack && index >= 0 && (
          <span
            aria-hidden
            data-thumb
            className="pointer-events-none absolute inset-y-1 left-1 rounded-[7px] bg-brand shadow-[inset_0_-2px_0_rgb(0_0_0/0.16)] transition-transform duration-(--dur-base) ease-standard"
            style={{
              width: `calc((100% - 0.5rem - ${n - 1} * 0.25rem) / ${n})`,
              transform: `translateX(calc(${index} * (100% + 0.25rem)))`,
            }}
          />
        )}
        {options.map((o) => {
          const on = value === o.value
          return (
            <label
              key={o.value}
              className={cn(
                'relative flex min-w-0 cursor-pointer transition-colors duration-(--dur-quick) flex-col justify-center rounded-[7px] px-2 py-2 has-[:focus-visible]:outline-2 has-[:focus-visible]:outline-offset-2 has-[:focus-visible]:outline-accent',
                stack ? 'items-start px-3 text-left sm:items-center sm:px-2 sm:text-center' : 'items-center text-center',
                on ? 'text-on-accent' : 'text-muted hover:text-ink',
                on && stack && 'bg-brand',
              )}
            >
              <input type="radio" name={name} value={o.value} checked={on} onChange={() => onChange(o.value)} className="sr-only" />
              <span className="font-medium">{o.label}</span>
              {o.hint && <span className={cn('text-[0.75rem]', on ? 'text-on-accent/80' : 'text-faint')}>{o.hint}</span>}
            </label>
          )
        })}
      </div>
    </fieldset>
  )
}
