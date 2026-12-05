import { beforeEach, describe, expect, it, vi } from 'vitest'
import { positions, type PositionEval } from './analysis'
import { analyseGame, cacheKey } from './gameAnalysis'

const SANS = ['f3', 'e5', 'g4', 'Qh4#']
const fens = positions(SANS).map((p) => p.fen)

function fakeEngine() {
  return { evaluate: vi.fn(async (fen: string): Promise<PositionEval> => ({ score: { cp: fens.indexOf(fen) * 10 }, best: 'e2e4' })) }
}

describe('analyseGame', () => {
  beforeEach(() => localStorage.clear())

  it('evaluates every position once (a finished game needs no engine for the last one), reporting progress', async () => {
    const engine = fakeEngine()
    const progress: number[] = []
    const evals = await analyseGame(engine, SANS, { onProgress: (done) => progress.push(done) })
    expect(evals).toHaveLength(5)
    expect(engine.evaluate).toHaveBeenCalledTimes(4)
    expect(evals![0]).toEqual({ score: { cp: 0 }, best: 'e2e4' })
    expect(evals![4]).toEqual({ score: { mate: 0, by: 'b' }, best: null })
    expect(progress).toEqual([0, 1, 2, 3, 4])
  })

  it('remembers the result on this device, so the same game is not evaluated twice', async () => {
    const first = await analyseGame(fakeEngine(), SANS)
    expect(localStorage.getItem(cacheKey(SANS))).not.toBeNull()
    const engine = fakeEngine()
    expect(await analyseGame(engine, SANS)).toEqual(first)
    expect(engine.evaluate).not.toHaveBeenCalled()
  })

  it('stops between positions when cancelled, and keeps nothing', async () => {
    const engine = fakeEngine()
    let calls = 0
    const evals = await analyseGame(engine, SANS, { cancelled: () => ++calls > 2 })
    expect(evals).toBeNull()
    expect(engine.evaluate).toHaveBeenCalledTimes(2)
    expect(localStorage.getItem(cacheKey(SANS))).toBeNull()
  })
})
