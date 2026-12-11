import { useEffect } from 'react'
import { setPageTitle } from './documentTitle'

/**
 * Names the page in the browser tab (WCAG 2.4.2): "Games · Trafonsjakk". Null while the name isn't known yet
 * (a game still loading) leaves the tab alone, so a 404 or crash page shown inside the page can name itself.
 */
export function usePageTitle(title: string | null | undefined) {
  useEffect(() => (title ? setPageTitle(title) : undefined), [title])
}
