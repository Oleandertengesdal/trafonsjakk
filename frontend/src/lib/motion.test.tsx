import { act, render, renderHook, screen } from '@testing-library/react'
import { afterEach, describe, expect, it, vi } from 'vitest'
import { readFileSync } from 'node:fs'
import { resolve } from 'node:path'
import { DURATION, prefersReducedMotion, useAnimatedNumber, useBoardAnimation, useReducedMotion } from './motion'

/** A matchMedia that says motion is fine (`no-preference`) or not, and can change its mind. */
function stubMotion(allowed: boolean) {
  const listeners = new Set<() => void>()
  const state = { allowed }
  vi.stubGlobal(
    'matchMedia',
    vi.fn((query: string) => ({
      get matches() {
        return query.includes('no-preference') ? state.allowed : !state.allowed
      },
      media: query,
      addEventListener: (_: string, l: () => void) => listeners.add(l),
      removeEventListener: (_: string, l: () => void) => listeners.delete(l),
    })),
  )
  return {
    set(next: boolean) {
      state.allowed = next
      listeners.forEach((l) => l())
    },
  }
}

// The stylesheet itself (Vitest doesn't load CSS)
const css = readFileSync(resolve(__dirname, '../index.css'), 'utf8')

afterEach(() => vi.useRealTimers())

describe('motion tokens', () => {
  it('match the CSS custom properties in index.css', () => {
    for (const [name, ms] of Object.entries(DURATION)) {
      expect(css, `--dur-${name}`).toMatch(new RegExp(`--dur-${name}: ${ms}ms;`))
    }
  })

  it('turn every animation off under prefers-reduced-motion, view transitions included', () => {
    const reduced = css.slice(css.lastIndexOf('@media (prefers-reduced-motion: reduce)'))
    expect(reduced).toMatch(/animation-duration: 1ms !important/)
    expect(reduced).toMatch(/transition-duration: 1ms !important/)
    expect(reduced).toMatch(/::view-transition-group\(\*\)[\s\S]*animation: none !important/)
    expect(reduced).toMatch(/--press-scale: 1;/)
  })
})

describe('useReducedMotion', () => {
  it('is reduced where the preference cannot be known (no matchMedia)', () => {
    vi.stubGlobal('matchMedia', undefined)
    expect(prefersReducedMotion()).toBe(true)
    expect(renderHook(() => useReducedMotion()).result.current).toBe(true)
  })

  it('follows the system setting, also when it changes while the page is open', () => {
    const media = stubMotion(true)
    const { result } = renderHook(() => useReducedMotion())
    expect(result.current).toBe(false)
    act(() => media.set(false))
    expect(result.current).toBe(true)
  })
})

describe('useBoardAnimation', () => {
  it('moves pieces at the base duration, and not at all with reduced motion', () => {
    stubMotion(true)
    expect(renderHook(() => useBoardAnimation()).result.current).toEqual({ showAnimations: true, animationDurationInMs: DURATION.base })
    stubMotion(false)
    expect(renderHook(() => useBoardAnimation()).result.current).toEqual({ showAnimations: false, animationDurationInMs: 0 })
  })
})

function Counter({ value }: { value: number }) {
  return <span data-testid="n">{useAnimatedNumber(value)}</span>
}

describe('useAnimatedNumber', () => {
  it('shows the first value as it is and counts to a new one', () => {
    stubMotion(true)
    vi.useFakeTimers({ toFake: ['requestAnimationFrame', 'cancelAnimationFrame', 'performance'] })
    const { rerender } = render(<Counter value={1500} />)
    expect(screen.getByTestId('n')).toHaveTextContent('1500')
    rerender(<Counter value={1516} />)
    // Still the old number until the first frame, then on its way, then there
    expect(screen.getByTestId('n')).toHaveTextContent('1500')
    act(() => vi.advanceTimersByTime(DURATION.slow / 4))
    const midway = Number(screen.getByTestId('n').textContent)
    expect(midway).toBeGreaterThan(1500)
    expect(midway).toBeLessThan(1516)
    act(() => vi.advanceTimersByTime(DURATION.slow))
    expect(screen.getByTestId('n')).toHaveTextContent('1516')
  })

  it('jumps straight to the new value with reduced motion', () => {
    stubMotion(false)
    const { rerender } = render(<Counter value={1500} />)
    rerender(<Counter value={1488} />)
    expect(screen.getByTestId('n')).toHaveTextContent('1488')
  })
})
