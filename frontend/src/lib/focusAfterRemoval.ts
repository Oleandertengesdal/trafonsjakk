/**
 * Before a row with focus inside it disappears (an optimistic decline, a filter cleared away), move focus somewhere
 * sensible so keyboard and screen-reader users aren't dropped on <body> (WCAG 2.4.3): the next row's first
 * control, else the previous row's, else the heading of the section the row is in, else the page's <h1>.
 */
const FOCUSABLE = 'a[href], button:not([disabled]), input:not([disabled]), select:not([disabled]), [tabindex]:not([tabindex="-1"])'

function focusHeading(h: HTMLElement | null | undefined): boolean {
  if (!h) return false
  if (!h.hasAttribute('tabindex')) h.setAttribute('tabindex', '-1')
  h.focus({ preventScroll: true })
  return document.activeElement === h
}

export function moveFocusFrom(row: HTMLElement | null, { sectionGoesToo = false } = {}) {
  if (!row || !row.contains(document.activeElement)) return
  const first = (el: Element | null) => el?.querySelector<HTMLElement>(FOCUSABLE) ?? null
  const sibling = first(row.nextElementSibling) ?? first(row.previousElementSibling)
  if (sibling) {
    sibling.focus({ preventScroll: true })
    return
  }
  const section = sectionGoesToo ? null : row.closest('section, [role="region"]')
  if (focusHeading(section?.querySelector<HTMLElement>('h2, h3'))) return
  focusHeading(document.querySelector<HTMLElement>('main h1, h1'))
}
