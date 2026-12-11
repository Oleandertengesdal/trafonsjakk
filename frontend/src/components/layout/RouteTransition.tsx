import { ViewTransition, type ReactNode } from 'react'
import { useParams, useResolvedPath } from 'react-router'

/**
 * Wraps a route's page so that moving to another page cross-fades (Material's "fade through": the old page
 * fades out in 90 ms, the new one fades in and settles up 8 px over --dur-enter; CSS in index.css).
 *
 * Progressive enhancement: React's <ViewTransition> uses the browser's View Transitions API for updates made
 * in a transition, which is how the router changes pages. Where the API is missing, the page simply
 * changes; with reduced motion the CSS turns the animation off. Only entering and leaving animate: updates
 * inside a page (data arriving, a lazy page's code arriving) never do.
 */
export function RouteTransition({ children }: { children: ReactNode }) {
  // Every route's page sits in the same place in the tree, so React would see one page *updating* into the
  // next. Keyed by the part of the URL this route matched, the old page leaves and the new one enters.
  // A route's own sub-pages, like the puzzle tabs, share the key and don't cross-fade or remount.
  // For a splat route (puzzles/*) the resolved path includes the splat, so cut it off.
  const { pathname } = useResolvedPath('')
  const splat = useParams()['*']
  const key = (splat ? pathname.slice(0, pathname.length - splat.length) : pathname).replace(/(.)\/$/, '$1')
  return (
    <ViewTransition key={key} enter="page-enter" exit="page-exit" update="none" share="none" default="none">
      {children}
    </ViewTransition>
  )
}
