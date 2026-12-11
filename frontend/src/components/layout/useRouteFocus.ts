import { useEffect, useRef } from 'react'
import { useLocation } from 'react-router'

/** How long to wait for a page's heading (data, a lazy page's code) before settling for the main region. */
const WAIT_MS = 3000

/**
 * After moving to another page, puts keyboard and screen-reader focus at the start of the new page: on its
 * <h1>, or the main region until there is one. Focus that would otherwise be lost (the old page's link is
 * gone) or left behind in the navigation now starts where the content does. Nothing is announced beyond
 * what focusing the heading reads, and the programmatic focus draws no ring (`[data-route-focus]` in
 * index.css).
 *
 * Left alone: the first load, a change of the query only (filters, the next page of a list), navigation
 * from a link inside the page that is still there (tabs within a page), and an open dialog.
 * Focus moves with `preventScroll`, so it never fights useScrollRestoration or the page transition.
 */
export function useRouteFocus(mainId = 'main') {
  const { pathname } = useLocation()
  const last = useRef(pathname)

  useEffect(() => {
    if (last.current === pathname) return
    last.current = pathname
    const main = document.getElementById(mainId)
    if (!main) return

    const leaveAlone = () => {
      if (document.querySelector('dialog[open]')) return true
      const active = document.activeElement
      // In-page navigation: the link pressed is still on the page (a tab, a filter)
      return !!active && active !== document.body && active !== main && main.contains(active) && !active.matches('[data-route-focus]')
    }
    if (leaveAlone()) return
    // Whatever had focus when the page changed; if the person moves it themselves, we stop
    const before = document.activeElement

    const focus = (el: HTMLElement) => {
      if (!el.hasAttribute('tabindex')) el.setAttribute('tabindex', '-1')
      el.setAttribute('data-route-focus', '')
      el.focus({ preventScroll: true })
    }
    const heading = () => main.querySelector<HTMLElement>('h1')
    const h1 = heading()
    if (h1) {
      focus(h1)
      return
    }

    // The heading isn't there yet: hold focus on the main region and move to the heading when it arrives
    focus(main)
    const observer = new MutationObserver(() => {
      const h = heading()
      if (!h) return
      observer.disconnect()
      const active = document.activeElement
      if ((active === main || active === before || active === document.body) && !document.querySelector('dialog[open]')) focus(h)
    })
    observer.observe(main, { childList: true, subtree: true })
    const timer = window.setTimeout(() => observer.disconnect(), WAIT_MS)
    return () => {
      observer.disconnect()
      window.clearTimeout(timer)
    }
  }, [pathname, mainId])
}
