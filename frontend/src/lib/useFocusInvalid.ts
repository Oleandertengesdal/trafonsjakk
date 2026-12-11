import { useCallback, useEffect, useRef, useState } from 'react'

/**
 * After a submit that didn't go through, moves focus to the first field marked invalid (aria-invalid) inside
 * `ref`, opening a collapsed <details> around it and scrolling it to the middle of the screen, so the
 * message is read out and seen (WCAG 3.3.1, 2.4.3). Call `focusInvalid()` after setting the errors: it waits
 * for them to be rendered.
 */
export function useFocusInvalid<T extends HTMLElement = HTMLFormElement>() {
  const ref = useRef<T>(null)
  const [attempt, setAttempt] = useState(0)
  useEffect(() => {
    if (attempt === 0) return
    const field = ref.current?.querySelector<HTMLElement>('[aria-invalid="true"]')
    if (!field) return
    const details = field.closest('details')
    if (details && !details.open) details.open = true
    field.focus({ preventScroll: true })
    const reduce = window.matchMedia?.('(prefers-reduced-motion: reduce)').matches
    field.scrollIntoView?.({ block: 'center', behavior: reduce ? 'auto' : 'smooth' })
  }, [attempt])
  const focusInvalid = useCallback(() => setAttempt((n) => n + 1), [])
  return { ref, focusInvalid }
}
