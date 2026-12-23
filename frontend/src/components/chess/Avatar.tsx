import { cn } from '../../lib/cn'
import { plainName } from '../../lib/names'

// Initials on a quiet, fixed tone per person: the same in both themes, so white initials always have enough contrast.
const tones = ['bg-[#5b5557]', 'bg-[#2f6b52]', 'bg-[#7a5a1c]', 'bg-[#b3202a]', 'bg-[#335c8a]', 'bg-[#5f4b73]', 'bg-[#1f6470]']

function hash(s: string) {
  let h = 0
  for (let i = 0; i < s.length; i++) h = (h * 31 + s.charCodeAt(i)) | 0
  return Math.abs(h)
}

function initials(name: string) {
  // Initials of the name itself, not of a nickname in quotes
  const parts = plainName(name).split(/\s+/).filter(Boolean)
  if (parts.length === 0) return '?'
  const first = parts[0][0] ?? ''
  const last = parts.length > 1 ? (parts[parts.length - 1][0] ?? '') : ''
  return (first + last).toUpperCase()
}

/** A player's initials on a disc in their own colour. */
export function Avatar({ name, seed, size = 'md', className }: { name: string; seed: string; size?: 'sm' | 'md' | 'lg' | 'xl'; className?: string }) {
  return (
    <span
      aria-hidden
      className={cn(
        'inline-flex shrink-0 items-center justify-center rounded-full font-medium leading-none text-white',
        tones[hash(seed) % tones.length],
        size === 'sm' && 'size-7 text-[0.6875rem]',
        size === 'md' && 'size-9 text-[0.8125rem]',
        size === 'lg' && 'size-14 text-lg',
        size === 'xl' && 'size-18 text-2xl',
        className,
      )}
    >
      {initials(name)}
    </span>
  )
}
