import { describe, expect, it } from 'vitest'
import { holdsLastEval } from './useStockfish'

describe('holdsLastEval: may the evaluation bar keep the last score while the engine gets to this position', () => {
  it('yes, for an open position while the engine starts, reviews or thinks', () => {
    expect(holdsLastEval({ status: 'loading' }, 'open')).toBe(true)
    expect(holdsLastEval({ status: 'reviewing', done: 3, total: 40 }, 'open')).toBe(true)
    expect(holdsLastEval({ status: 'ready', depth: 0, lines: [] }, 'open')).toBe(true)
  })

  it('never for a position the engine may not look at, or before it knows (fair play: no score, not the one before)', () => {
    for (const access of ['locked', 'checking', 'unavailable'] as const) {
      expect(holdsLastEval({ status: 'loading' }, access)).toBe(false)
      expect(holdsLastEval({ status: 'reviewing', done: 3, total: 40 }, access)).toBe(false)
      expect(holdsLastEval({ status: 'ready', depth: 0, lines: [] }, access)).toBe(false)
    }
  })

  it('not when the engine is off or failed', () => {
    expect(holdsLastEval({ status: 'off' }, 'open')).toBe(false)
    expect(holdsLastEval({ status: 'error' }, 'open')).toBe(false)
  })
})
