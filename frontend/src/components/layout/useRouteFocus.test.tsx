import { act, render, screen } from '@testing-library/react'
import { useState } from 'react'
import { Link, MemoryRouter, Route, Routes, useNavigate } from 'react-router'
import { describe, expect, it } from 'vitest'
import { useRouteFocus } from './useRouteFocus'

function Late() {
  // A page whose heading arrives after a moment (data loading)
  const [ready, setReady] = useState(false)
  return ready ? <h1>Late page</h1> : <button onClick={() => setReady(true)}>load</button>
}

function Shell() {
  useRouteFocus()
  const navigate = useNavigate()
  return (
    <>
      <nav>
        <Link to="/b">to b</Link>
        <Link to="/late">to late</Link>
        <button onClick={() => navigate('/a?page=2')}>filter</button>
      </nav>
      <main id="main">
        <Routes>
          <Route path="/a" element={<h1>Page A</h1>} />
          <Route
            path="/b/*"
            element={
              <>
                <h1>Page B</h1>
                <Link to="/b/tab">tab</Link>
              </>
            }
          />
          <Route path="/late" element={<Late />} />
        </Routes>
      </main>
      <dialog />
    </>
  )
}

function setup(path = '/a') {
  render(
    <MemoryRouter initialEntries={[path]}>
      <Shell />
    </MemoryRouter>,
  )
}

describe('useRouteFocus', () => {
  it('leaves focus alone on the first load and on a query change', () => {
    setup()
    expect(document.activeElement).toBe(document.body)
    const filter = screen.getByRole('button', { name: 'filter' })
    act(() => {
      filter.focus()
      filter.click()
    })
    expect(filter).toHaveFocus()
  })

  it('moves focus from the navigation to the new page’s heading, without a tab stop', () => {
    setup()
    const link = screen.getByRole('link', { name: 'to b' })
    act(() => {
      link.focus()
      link.click()
    })
    const h1 = screen.getByRole('heading', { name: 'Page B' })
    expect(h1).toHaveFocus()
    expect(h1).toHaveAttribute('tabindex', '-1')
    expect(h1).toHaveAttribute('data-route-focus')
  })

  it('leaves a link inside the page alone (tabs within a page)', () => {
    setup('/b')
    const tab = screen.getByRole('link', { name: 'tab' })
    act(() => {
      tab.focus()
      tab.click()
    })
    expect(tab).toHaveFocus()
  })

  it('holds focus on main until the heading arrives', async () => {
    setup()
    act(() => screen.getByRole('link', { name: 'to late' }).click())
    expect(document.getElementById('main')).toHaveFocus()
    await act(async () => screen.getByRole('button', { name: 'load' }).click())
    expect(screen.getByRole('heading', { name: 'Late page' })).toHaveFocus()
  })

  it('never takes focus out of an open dialog', () => {
    setup()
    const dialog = document.querySelector('dialog')!
    dialog.setAttribute('open', '')
    const link = screen.getByRole('link', { name: 'to b' })
    act(() => {
      link.focus()
      link.click()
    })
    expect(screen.getByRole('heading', { name: 'Page B' })).not.toHaveFocus()
  })
})
