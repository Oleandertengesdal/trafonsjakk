import { useLayoutEffect, useRef } from 'react'

/**
 * Moves one indicator (a pill) onto the active item of a navigation, so it slides from the old item to the
 * new one instead of one blinking off and the other on. Only `transform` is animated (by the indicator's
 * own CSS transition, --dur-base); its size is set at once. Before the first placement, and when a resize
 * moves things, it jumps without animating. With no active item it fades out.
 *
 * `target`: the element inside the active item that the pill should cover.
 * `key`: changes when the active item may have changed (the path).
 * Returns the refs for the navigation (positioned) and the indicator (absolute, top left, with a transform
 * and opacity transition).
 */
export function useActiveIndicator<C extends HTMLElement, I extends HTMLElement>(key: string, target = '[aria-current="page"]') {
  const container = useRef<C>(null)
  const indicator = useRef<I>(null)
  useLayoutEffect(() => {
    const box = container.current
    const mark = indicator.current
    if (!box || !mark) return
    const place = (animate: boolean) => {
      const active = box.querySelector<HTMLElement>(target)
      if (!active || active.offsetParent === null) {
        mark.style.opacity = '0'
        return
      }
      const b = box.getBoundingClientRect()
      const a = active.getBoundingClientRect()
      const wasHidden = mark.style.opacity !== '1'
      if (!animate || wasHidden) mark.style.transition = 'none'
      mark.style.width = `${a.width}px`
      mark.style.height = `${a.height}px`
      mark.style.transform = `translate(${a.left - b.left}px, ${a.top - b.top}px)`
      mark.style.opacity = '1'
      if (!animate || wasHidden) {
        // Apply the jump now, then let later moves animate again
        void mark.offsetWidth
        mark.style.transition = ''
      }
    }
    place(mark.dataset.placed === 'true')
    mark.dataset.placed = 'true'
    if (typeof ResizeObserver === 'undefined') return
    const resized = new ResizeObserver(() => place(false))
    resized.observe(box)
    return () => resized.disconnect()
  }, [key, target])
  return { container, indicator }
}
