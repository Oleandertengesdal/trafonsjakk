import { useEffect, useLayoutEffect, useRef } from 'react'
import { useLocation, useNavigationType } from 'react-router'

// Where each history entry was left, by its key, in sessionStorage, so a reload, or coming back from another
// site, returns to the same place (we turn the browser's own restoration off). In memory if storage is blocked.
const STORE = 'tf-scroll'
const MAX_ENTRIES = 50
const memory = new Map<string, number>()

function stored(): Map<string, number> | null {
  try {
    return new Map(Object.entries(JSON.parse(sessionStorage.getItem(STORE) ?? '{}') as Record<string, number>))
  } catch {
    return null
  }
}

function positionOf(key: string): number | undefined {
  return (stored() ?? memory).get(key)
}

function remember(key: string, top: number) {
  memory.delete(key)
  memory.set(key, top)
  const all = stored()
  if (!all) return
  all.delete(key)
  all.set(key, top)
  try {
    sessionStorage.setItem(STORE, JSON.stringify(Object.fromEntries([...all].slice(-MAX_ENTRIES))))
  } catch {
    // Storage full or blocked: the in-memory copy still works within this page load
  }
}

/** How long to keep trying to reach a saved position while the page's content arrives. */
const RETRY_FRAMES = 90

/**
 * Scroll like a website should: a new page starts at the top; Back and Forward, and a reload, return to
 * where you were on that page. Changing only the query (a filter, the next page of a list) leaves the
 * scroll alone. Runs in a layout effect, so the page is in place before it is painted (and before a view
 * transition takes its picture of the new page). If the page is still too short to reach the saved place
 * (a skeleton while data loads), it tries again each frame for a moment, and stops as soon as you scroll.
 */
export function useScrollRestoration() {
  const { key, pathname } = useLocation()
  const type = useNavigationType()
  const lastPath = useRef(pathname)
  const currentKey = useRef(key)

  useEffect(() => {
    if ('scrollRestoration' in window.history) window.history.scrollRestoration = 'manual'
  }, [])

  useLayoutEffect(() => {
    currentKey.current = key
    const newPage = lastPath.current !== pathname
    lastPath.current = pathname
    const saved = type === 'POP' ? positionOf(key) : undefined
    if (saved === undefined) {
      if (newPage) window.scrollTo({ top: 0 })
      return
    }
    window.scrollTo({ top: saved })
    if (saved <= 0) return

    // Not reachable yet: try again as the page grows, until you take over
    let frames = 0
    let frame = 0
    let stopped = false
    const stop = () => {
      stopped = true
      cancelAnimationFrame(frame)
      for (const e of USER_SCROLL) window.removeEventListener(e, stop)
    }
    const USER_SCROLL = ['wheel', 'touchstart', 'keydown', 'pointerdown'] as const
    for (const e of USER_SCROLL) window.addEventListener(e, stop, { passive: true, once: true })
    const retry = () => {
      if (stopped || ++frames > RETRY_FRAMES) return stop()
      const reachable = document.documentElement.scrollHeight - window.innerHeight >= saved
      if (Math.abs(window.scrollY - saved) <= 1 && frames > 1) return stop()
      if (reachable) {
        window.scrollTo({ top: saved })
        return stop()
      }
      frame = requestAnimationFrame(retry)
    }
    frame = requestAnimationFrame(retry)
    return stop
  }, [key, pathname, type])

  useEffect(() => {
    let frame = 0
    const onScroll = () => {
      cancelAnimationFrame(frame)
      frame = requestAnimationFrame(() => {
        // A scroll caused by arriving on the next page belongs to that page, not this one
        if (currentKey.current !== key) return
        remember(key, window.scrollY)
      })
    }
    window.addEventListener('scroll', onScroll, { passive: true })
    return () => {
      window.removeEventListener('scroll', onScroll)
      cancelAnimationFrame(frame)
    }
  }, [key])
}
