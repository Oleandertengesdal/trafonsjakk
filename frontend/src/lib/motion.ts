// The motion tokens for code that animates from JavaScript (the chess boards, a number counting), kept equal
// to the CSS ones in index.css (a test checks), and the reduced-motion preference as a hook.
// See docs/DESIGN.md for which token is for what.
import { useEffect, useRef, useState, useSyncExternalStore } from 'react'

/** Milliseconds; the same as --dur-* in index.css. */
export const DURATION = {
  press: 100,
  quick: 150,
  base: 200,
  enter: 250,
  exit: 150,
  slow: 400,
} as const

// Like Tailwind's `motion-safe`: animate only when the system says motion is fine, so where it can't be
// known (no matchMedia: old browsers, tests, server rendering) things simply change
const NO_PREFERENCE = '(prefers-reduced-motion: no-preference)'

/** Whether to keep motion to a minimum: the person asked for less, or we can't tell. */
export function prefersReducedMotion(): boolean {
  return !(typeof window !== 'undefined' && typeof window.matchMedia === 'function' && window.matchMedia(NO_PREFERENCE).matches)
}

function subscribe(onChange: () => void) {
  if (typeof window === 'undefined' || typeof window.matchMedia !== 'function') return () => {}
  const query = window.matchMedia(NO_PREFERENCE)
  query.addEventListener?.('change', onChange)
  return () => query.removeEventListener?.('change', onChange)
}

/** The reduced-motion preference, kept up to date if it changes while the page is open (WCAG 2.3.3). */
export function useReducedMotion(): boolean {
  return useSyncExternalStore(subscribe, prefersReducedMotion, () => true)
}

/**
 * Options for react-chessboard so every board moves its pieces at the same speed (--dur-base), and not at
 * all when reduced motion is asked for.
 */
export function useBoardAnimation(): { showAnimations: boolean; animationDurationInMs: number } {
  const reduced = useReducedMotion()
  return { showAnimations: !reduced, animationDurationInMs: reduced ? 0 : DURATION.base }
}

const easeOut = (p: number) => 1 - (1 - p) ** 3

/**
 * A number that counts to its new value when it changes in place (a rating after a game), instead of
 * jumping. The first value shows as it is; with reduced motion every value does.
 */
export function useAnimatedNumber(value: number, duration: number = DURATION.slow): number {
  const reduced = useReducedMotion()
  const [shown, setShown] = useState(value)
  const current = useRef(value)
  useEffect(() => {
    if (reduced) {
      current.current = value
      return
    }
    const from = current.current
    if (from === value) return
    const start = performance.now()
    let frame = requestAnimationFrame(function tick(t) {
      const p = Math.min(1, Math.max(0, (t - start) / duration))
      const next = p === 1 ? value : Math.round(from + (value - from) * easeOut(p))
      current.current = next
      setShown(next)
      if (p < 1) frame = requestAnimationFrame(tick)
    })
    return () => cancelAnimationFrame(frame)
  }, [value, duration, reduced])
  return reduced ? value : shown
}
