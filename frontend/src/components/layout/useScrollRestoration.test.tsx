import { act, render, screen } from '@testing-library/react'
import { MemoryRouter, Route, Routes, useNavigate } from 'react-router'
import { describe, expect, it, vi } from 'vitest'
import { useScrollRestoration } from './useScrollRestoration'

function Shell() {
  useScrollRestoration()
  const navigate = useNavigate()
  return (
    <>
      <button onClick={() => navigate('/b')}>b</button>
      <button onClick={() => navigate('/a?page=2')}>filter</button>
      <button onClick={() => navigate(-1)}>back</button>
    </>
  )
}

describe('useScrollRestoration', () => {
  it('starts a new page at the top, leaves a query change alone, and Back returns to where you were', async () => {
    const scrollTo = vi.fn()
    vi.stubGlobal('scrollTo', scrollTo)
    vi.useFakeTimers({ toFake: ['requestAnimationFrame'] })
    render(
      <MemoryRouter initialEntries={['/a']}>
        <Routes>
          <Route path="*" element={<Shell />} />
        </Routes>
      </MemoryRouter>,
    )
    expect(scrollTo).not.toHaveBeenCalled()

    // Read down page A
    Object.defineProperty(window, 'scrollY', { value: 640, configurable: true })
    act(() => {
      window.dispatchEvent(new Event('scroll'))
      vi.advanceTimersToNextFrame()
    })

    act(() => screen.getByRole('button', { name: 'filter' }).click())
    expect(scrollTo).not.toHaveBeenCalled()

    act(() => screen.getByRole('button', { name: 'b' }).click())
    expect(scrollTo).toHaveBeenLastCalledWith({ top: 0 })

    await act(async () => screen.getByRole('button', { name: 'back' }).click())
    // Back to /a?page=2, which was never scrolled: a query change of the same page, so it stays as it was
    act(() => screen.getByRole('button', { name: 'back' }).click())
    // Back on /a, the entry read down to 640
    expect(scrollTo).toHaveBeenLastCalledWith({ top: 640 })
    vi.useRealTimers()
  })

  it('after a reload goes back to where you were, once the page has loaded enough to get there', () => {
    sessionStorage.setItem('tf-scroll', JSON.stringify({ default: 900 }))
    const scrollTo = vi.fn()
    vi.stubGlobal('scrollTo', scrollTo)
    vi.useFakeTimers({ toFake: ['requestAnimationFrame'] })
    Object.defineProperty(window, 'scrollY', { value: 0, configurable: true })
    Object.defineProperty(window, 'innerHeight', { value: 800, configurable: true })
    const height = (h: number) => Object.defineProperty(document.documentElement, 'scrollHeight', { value: h, configurable: true })
    height(1000) // the skeleton: not tall enough yet
    render(
      <MemoryRouter initialEntries={['/a']}>
        <Routes>
          <Route path="*" element={<Shell />} />
        </Routes>
      </MemoryRouter>,
    )
    expect(scrollTo).toHaveBeenCalledWith({ top: 900 })
    scrollTo.mockClear()
    act(() => vi.advanceTimersToNextFrame())
    expect(scrollTo).not.toHaveBeenCalled()
    // The list arrives
    height(3000)
    act(() => vi.advanceTimersToNextFrame())
    expect(scrollTo).toHaveBeenCalledWith({ top: 900 })
    vi.useRealTimers()
    sessionStorage.clear()
  })
})
