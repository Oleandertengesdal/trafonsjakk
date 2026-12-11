import { cn } from '../../lib/cn'

/**
 * A tick in a ring that pops in and draws itself: "that worked". For the moment something is confirmed,
 * accepted, saved or copied, in a toast, beside a button, or in place of an icon that just did its job.
 *
 *   <SuccessCheck />                       decorative, next to text that says what happened
 *   <SuccessCheck label={t.common.copied} />   on its own: says it to screen readers too
 *
 * It plays once when it mounts; give it a `key` to play it again. Uses the motion tokens (ring: --dur-slow
 * with the celebratory overshoot; tick: --dur-base), and with reduced motion it is simply there.
 * The colour is the current text colour (`className="text-win"`), the size 1em unless a size class is given.
 */
export function SuccessCheck({ label, className }: { label?: string; className?: string }) {
  return (
    <svg
      viewBox="0 0 24 24"
      fill="none"
      stroke="currentColor"
      strokeWidth={2.25}
      strokeLinecap="round"
      strokeLinejoin="round"
      role={label ? 'img' : undefined}
      aria-label={label}
      aria-hidden={label ? undefined : true}
      data-success-check
      className={cn('size-[1em] shrink-0', className)}
    >
      <circle className="success-check-ring" cx="12" cy="12" r="10" />
      <path className="success-check-tick" pathLength={1} d="m7.5 12.5 3 3 6-6.5" />
    </svg>
  )
}
