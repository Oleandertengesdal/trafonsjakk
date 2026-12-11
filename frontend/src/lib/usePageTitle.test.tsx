import { render } from '@testing-library/react'
import { afterEach, beforeEach, describe, expect, it } from 'vitest'
import { resetTitle } from './documentTitle'
import { usePageTitle } from './usePageTitle'

function Page({ title }: { title: string | null }) {
  usePageTitle(title)
  return null
}

describe('usePageTitle', () => {
  beforeEach(() => {
    document.title = 'Trafonsjakk'
    resetTitle()
  })
  afterEach(() => resetTitle())

  it('names the page while it is shown, follows changes and clears on leaving', () => {
    const { rerender, unmount } = render(<Page title={null} />)
    expect(document.title).toBe('Trafonsjakk')
    rerender(<Page title="Bob Dahl" />)
    expect(document.title).toBe('Bob Dahl · Trafonsjakk')
    rerender(<Page title="Kari Nordmann" />)
    expect(document.title).toBe('Kari Nordmann · Trafonsjakk')
    unmount()
    expect(document.title).toBe('Trafonsjakk')
  })
})
