import { beforeEach, describe, expect, it, vi } from 'vitest'
import { positions, type PositionEval } from './analysis'
import { positionKey, readyLocks, setLocks } from './fairPlay'
import { analyseGame, cacheKey } from './gameAnalysis'

const SANS = ['f3', 'e5', 'g4', 'Qh4#']
const fens = positions(SANS).map((p) => p.fen)

function fakeEngine() {
  return { evaluate: vi.fn(async (fen: string): Promise<PositionEval> => ({ score: { cp: fens.indexOf(fen) * 10 }, best: 'e2e4' })) }
}

describe('analyseGame', () => {
  beforeEach(() => {
    localStorage.clear()
    setLocks(readyLocks('none', []))
  })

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

  it('leaves out positions the engine is off for, without asking the engine, and keeps nothing on this device', async () => {
    setLocks(readyLocks('v1', [positionKey(fens[1]), positionKey(fens[2])]))
    const engine = fakeEngine()
    const evals = await analyseGame(engine, SANS)
    expect(evals).toEqual([{ score: { cp: 0 }, best: 'e2e4' }, null, null, { score: { cp: 30 }, best: 'e2e4' }, { score: { mate: 0, by: 'b' }, best: null }])
    expect(engine.evaluate.mock.calls.map(([fen]) => fen)).toEqual([fens[0], fens[3]])
    expect(localStorage.getItem(cacheKey(SANS))).toBeNull()

    // Once free, only the gaps are evaluated, and then it's remembered
    setLocks(readyLocks('v2', []))
    const again = fakeEngine()
    const filled = await analyseGame(again, SANS, { known: evals })
    expect(again.evaluate.mock.calls.map(([fen]) => fen)).toEqual([fens[1], fens[2]])
    expect(filled!.every((e) => e !== null)).toBe(true)
    expect(localStorage.getItem(cacheKey(SANS))).not.toBeNull()
  })
})
