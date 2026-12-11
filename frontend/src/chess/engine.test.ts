import { beforeEach, describe, expect, it } from 'vitest'
import type { EngineLine } from './analysis'
import { Engine, type EngineWorker } from './engine'
import { EngineWithheld, positionKey, readyLocks, setLocks } from './fairPlay'

/** Answers like Stockfish over UCI. `script` maps a "go" to the lines the engine prints. */
class FakeWorker implements EngineWorker {
  onmessage: ((e: MessageEvent) => void) | null = null
  onerror: ((e: ErrorEvent) => void) | null = null
  sent: string[] = []
  terminated = false
  constructor(private script: string[]) {}
  postMessage(message: string) {
    this.sent.push(message)
    const say = (...lines: string[]) => queueMicrotask(() => lines.forEach((l) => this.onmessage?.({ data: l } as MessageEvent)))
    if (message === 'uci') say('id name Stockfish 18 Lite', 'option name Hash type spin', 'uciok')
    else if (message === 'isready') say('readyok')
    else if (message.startsWith('go')) say(...this.script)
  }
  terminate() {
    this.terminated = true
  }
}

const BLACK_TO_MOVE = 'rnbqkbnr/pppppppp/8/8/4P3/8/PPPP1PPP/RNBQKBNR b KQkq - 0 1'

describe('Engine', () => {
  beforeEach(() => setLocks(readyLocks('none', [])))

  it('starts with the UCI handshake and evaluates from White’s side', async () => {
    const w = new FakeWorker([
      'info depth 1 score cp 10 pv e7e5',
      'info depth 14 seldepth 18 score cp -35 upperbound pv c7c5', // a bound, not a result
      'info depth 14 seldepth 18 multipv 1 score cp -28 nodes 1 pv c7c5 g1f3',
      'info depth 14 seldepth 18 multipv 2 score cp -12 nodes 1 pv e7e5 g1f3',
      'bestmove c7c5 ponder g1f3',
    ])
    const engine = await Engine.load(() => w)
    expect(w.sent.slice(0, 3)).toEqual(['uci', 'isready', 'ucinewgame'])
    const result = await engine.evaluate(BLACK_TO_MOVE)
    expect(w.sent).toContain(`position fen ${BLACK_TO_MOVE}`)
    expect(w.sent.some((s) => s.startsWith('go depth'))).toBe(true)
    // The two best moves, for "only move": the second-best's score comes along
    expect(w.sent).toContain('setoption name MultiPV value 2')
    expect(result).toEqual({ score: { cp: 28 }, best: 'c7c5', second: { cp: 12 } })
    engine.terminate()
    expect(w.terminated).toBe(true)
  })

  it('stopping it ends a search that is waiting, and anything asked afterwards', async () => {
    // Otherwise a loop awaiting the engine (analysing games one by one) would hang after leaving the page
    const w = new FakeWorker([]) // never answers a "go"
    const engine = await Engine.load(() => w)
    const waiting = engine.evaluate(BLACK_TO_MOVE)
    await new Promise((r) => setTimeout(r, 0))
    engine.terminate()
    await expect(waiting).rejects.toThrow()
    await expect(engine.evaluate(BLACK_TO_MOVE)).rejects.toThrow()
  })

  it('reports mates for the right side and no move in a finished position', async () => {
    const engine = await Engine.load(() => new FakeWorker(['info depth 5 score mate -1 pv d8h4', 'bestmove (none)']))
    const result = await engine.evaluate(BLACK_TO_MOVE)
    expect(result).toEqual({ score: { mate: 1, by: 'w' }, best: null, second: null })
  })

  it('has no second-best score with only one legal move, or one from a shallower search', async () => {
    const only = await Engine.load(() => new FakeWorker(['info depth 14 multipv 1 score cp -400 pv e8d7', 'bestmove e8d7']))
    expect((await only.evaluate(BLACK_TO_MOVE)).second).toBeNull()
    const cut = await Engine.load(
      () =>
        new FakeWorker([
          'info depth 9 multipv 2 score cp 50 pv e7e5',
          'info depth 12 multipv 1 score cp 10 pv c7c5',
          'bestmove c7c5',
        ]),
    )
    expect(await cut.evaluate(BLACK_TO_MOVE)).toEqual({ score: { cp: -10 }, best: 'c7c5', second: null })
  })

  it('fails instead of hanging when the worker errors', async () => {
    const w = new FakeWorker([])
    w.postMessage = function (this: FakeWorker, message: string) {
      this.sent.push(message)
      queueMicrotask(() => this.onerror?.({ message: 'WebAssembly is not allowed' } as ErrorEvent))
    }
    await expect(Engine.load(() => w)).rejects.toThrow('WebAssembly is not allowed')
  })

  it('analyses live: several lines, and a new position stops the old search first', async () => {
    const sent: string[] = []
    const w: EngineWorker = {
      onmessage: null,
      onerror: null,
      terminate() {},
      postMessage(message: string) {
        sent.push(message)
        const say = (...lines: string[]) => queueMicrotask(() => lines.forEach((l) => w.onmessage?.({ data: l } as MessageEvent)))
        if (message === 'uci') say('uciok')
        else if (message === 'isready') say('readyok')
        // A live search keeps going until told to stop
        else if (message.startsWith('go'))
          say('info depth 8 multipv 1 score cp 25 pv e7e5 g1f3', 'info depth 8 multipv 2 score cp 40 pv c7c5', 'info depth 9 multipv 1 score cp 30 upperbound pv e7e5')
        else if (message === 'stop') say('bestmove e7e5')
      },
    }
    const engine = await Engine.load(() => w)
    const seen: EngineLine[] = []
    await engine.analyse(BLACK_TO_MOVE, (line) => seen.push(line), { lines: 3, depth: 20 })
    await new Promise((r) => setTimeout(r, 0))
    expect(sent).toContain('setoption name MultiPV value 3')
    expect(sent).toContain('go depth 20')
    // From White's side; the bound is ignored
    expect(seen).toEqual([
      { rank: 1, depth: 8, score: { cp: -25 }, pv: ['e7e5', 'g1f3'] },
      { rank: 2, depth: 8, score: { cp: -40 }, pv: ['c7c5'] },
    ])

    const START = 'rnbqkbnr/pppppppp/8/8/8/8/PPPPPPPP/RNBQKBNR w KQkq - 0 1'
    await engine.analyse(START, () => {}, { lines: 3, depth: 20 })
    const stopAt = sent.lastIndexOf('stop')
    expect(stopAt).toBeGreaterThan(-1)
    expect(sent.indexOf(`position fen ${START}`)).toBeGreaterThan(stopAt)
    // MultiPV is only set when it changes
    expect(sent.filter((m) => m.startsWith('setoption')).length).toBe(1)
  })

  it('reviews with the same engine: a review position stops the live search and goes back to two lines', async () => {
    const sent: string[] = []
    const w: EngineWorker = {
      onmessage: null,
      onerror: null,
      terminate() {},
      postMessage(message: string) {
        sent.push(message)
        const say = (...lines: string[]) => queueMicrotask(() => lines.forEach((l) => w.onmessage?.({ data: l } as MessageEvent)))
        if (message === 'uci') say('uciok')
        else if (message === 'isready') say('readyok')
        else if (message.startsWith('go depth 18')) say('info depth 8 multipv 1 score cp 25 pv e7e5')
        else if (message.startsWith('go depth')) say('info depth 14 score cp 12 pv e7e5', 'bestmove e7e5')
        else if (message === 'stop') say('bestmove e7e5')
      },
    }
    const engine = await Engine.load(() => w)
    await engine.analyse(BLACK_TO_MOVE, () => {}, { lines: 3, depth: 18 })
    const result = await engine.evaluate(BLACK_TO_MOVE)
    expect(result).toEqual({ score: { cp: -12 }, best: 'e7e5', second: null })
    const after = sent.slice(sent.indexOf('go depth 18'))
    expect(after.slice(1, 3)).toEqual(['stop', 'setoption name MultiPV value 2'])
  })
})

describe('the fair-play gate in the engine', () => {
  const sentFor = (w: FakeWorker, fen: string) => w.sent.filter((m) => m.includes(fen))
  const ANSWER = ['info depth 14 score cp 20 pv e7e5', 'bestmove e7e5']

  it('refuses a locked position before Stockfish sees it, for the review and the live search alike', async () => {
    setLocks(readyLocks('v1', [positionKey(BLACK_TO_MOVE)]))
    const w = new FakeWorker(ANSWER)
    const engine = await Engine.load(() => w)
    await expect(engine.evaluate(BLACK_TO_MOVE)).rejects.toBeInstanceOf(EngineWithheld)
    const lines: EngineLine[] = []
    await expect(engine.analyse(BLACK_TO_MOVE, (l) => lines.push(l))).rejects.toMatchObject({ reason: 'locked' })
    expect(sentFor(w, BLACK_TO_MOVE)).toEqual([])
    expect(w.sent.some((m) => m.startsWith('go'))).toBe(false)
    expect(lines).toEqual([])
    // The same pieces with other castling rights and counters are the same position
    await expect(engine.evaluate('rnbqkbnr/pppppppp/8/8/4P3/8/PPPP1PPP/RNBQKBNR b - - 3 9')).rejects.toBeInstanceOf(EngineWithheld)

    // Other positions are fine, and so is this one once it's free again
    const start = 'rnbqkbnr/pppppppp/8/8/8/8/PPPPPPPP/RNBQKBNR w KQkq - 0 1'
    expect(await engine.evaluate(start)).toEqual({ score: { cp: 20 }, best: 'e7e5', second: null })
    setLocks(readyLocks('v2', []))
    expect(await engine.evaluate(BLACK_TO_MOVE)).toEqual({ score: { cp: -20 }, best: 'e7e5', second: null })
  })

  it('waits for the first list before evaluating anything (fail closed)', async () => {
    setLocks({ status: 'checking' })
    const w = new FakeWorker(ANSWER)
    const engine = await Engine.load(() => w)
    let done = false
    const evaluating = engine.evaluate(BLACK_TO_MOVE).then((r) => ((done = true), r))
    await new Promise((r) => setTimeout(r, 20))
    expect(done).toBe(false)
    expect(sentFor(w, BLACK_TO_MOVE)).toEqual([])
    setLocks(readyLocks('v1', []))
    expect(await evaluating).toEqual({ score: { cp: -20 }, best: 'e7e5', second: null })
  })

  it('stays off when the list can’t be fetched', async () => {
    setLocks({ status: 'unavailable' })
    const w = new FakeWorker(ANSWER)
    const engine = await Engine.load(() => w)
    await expect(engine.evaluate(BLACK_TO_MOVE)).rejects.toMatchObject({ reason: 'unavailable' })
    expect(sentFor(w, BLACK_TO_MOVE)).toEqual([])
  })
})
