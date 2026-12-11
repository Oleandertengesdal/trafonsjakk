import { render, screen } from '@testing-library/react'
import userEvent from '@testing-library/user-event'
import { Link, MemoryRouter, Route, Routes } from 'react-router'
import { useState } from 'react'
import { describe, expect, it } from 'vitest'
import { RouteTransition } from './RouteTransition'

function App() {
  return (
    <MemoryRouter initialEntries={['/a']}>
      <Link to="/b">to b</Link>
      <Routes>
        <Route path="/a" element={<RouteTransition><h1>Page A</h1></RouteTransition>} />
        <Route path="/b" element={<RouteTransition><h1>Page B</h1></RouteTransition>} />
      </Routes>
    </MemoryRouter>
  )
}

// With the API present, the cross-fade itself is checked in a real browser (Playwright, docs/DESIGN.md)
describe('RouteTransition', () => {
  it('just changes the page where the View Transitions API is missing', async () => {
    expect('startViewTransition' in document).toBe(false)
    render(<App />)
    expect(screen.getByRole('heading', { name: 'Page A' })).toBeInTheDocument()
    await userEvent.click(screen.getByRole('link', { name: 'to b' }))
    expect(await screen.findByRole('heading', { name: 'Page B' })).toBeInTheDocument()
    expect(screen.queryByRole('heading', { name: 'Page A' })).toBeNull()
  })

  it("keeps a route's own sub-pages (a splat route like puzzles/*) mounted, so focus and state survive", async () => {
    function Tabs() {
      const [n, setN] = useState(0)
      return (
        <>
          <button onClick={() => setN(n + 1)}>clicked {n}</button>
          <Link to="/puzzles/rush">Rush</Link>
        </>
      )
    }
    render(
      <MemoryRouter initialEntries={['/puzzles']}>
        <Routes>
          <Route path="/puzzles/*" element={<RouteTransition><Tabs /></RouteTransition>} />
        </Routes>
      </MemoryRouter>,
    )
    await userEvent.click(screen.getByRole('button', { name: 'clicked 0' }))
    const rush = screen.getByRole('link', { name: 'Rush' })
    rush.focus()
    await userEvent.keyboard('{Enter}')
    expect(screen.getByRole('button', { name: 'clicked 1' })).toBeInTheDocument()
    expect(document.activeElement).toBe(rush)
  })
})
