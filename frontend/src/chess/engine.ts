// Talks to Stockfish (public/engine, GPLv3) running in a Web Worker, over the UCI text protocol. Every position
// goes through the fair-play gate first (chess/fairPlay.ts): one an online game being played is in never
// reaches Stockfish.
import { assertEngineAllowed } from './fairPlay'
import { parseInfoLine, scoreFromInfo, type EngineLine, type PositionEval, type Score } from './analysis'

export const ENGINE_URL = '/engine/stockfish-18-lite-single.js'
export const ENGINE_NAME = 'Stockfish 18'
/** Search depth per position: strong enough to judge club games, quick on a phone. */
export const DEPTH = 14
/** …but never more than this per position, in case a position is very complex. */
export const MAX_MS = 1500
/** The review asks for the two best moves in every position: the second's score tells an only move (chess/classify.ts). */
export const REVIEW_LINES = 2

/** The bit of Worker the engine needs; tests pass a fake. */
export interface EngineWorker {
  postMessage(message: string): void
  terminate(): void
  onmessage: ((e: MessageEvent) => void) | null
  onerror: ((e: ErrorEvent) => void) | null
}

/** Live analysis: how deep to go and how many alternatives to show. Deep enough to be trusted, and it stops. */
export const LIVE_DEPTH = 18
export const LIVE_LINES = 3

export class Engine {
  private lines: ((line: string) => void)[] = []
  private failure: ((e: Error) => void) | null = null
  /** The search running now (live analysis), and the queue of positions waiting to be searched. */
  private search: Promise<string> | null = null
  private queue: Promise<void> = Promise.resolve()
  private multiPv = 1
  private terminated = false

  private constructor(private readonly worker: EngineWorker) {
    worker.onmessage = (e: MessageEvent) => {
      const text = typeof e.data === 'string' ? e.data : String(e.data)
      for (const line of text.split('\n')) for (const l of [...this.lines]) l(line)
    }
    worker.onerror = (e: ErrorEvent) => this.failure?.(new Error(e.message || 'Engine failed'))
  }

  /** Starts the engine and waits until it's ready. */
  static async load(create: () => EngineWorker = () => new Worker(ENGINE_URL) as unknown as EngineWorker): Promise<Engine> {
    const engine = new Engine(create())
    await engine.until('uci', (l) => l === 'uciok')
    await engine.until('isready', (l) => l === 'readyok')
    engine.worker.postMessage('ucinewgame')
    return engine
  }

  /**
   * Evaluates one position (for the whole-game review): the score of the best move and of the second-best
   * (null when there is only one legal move), from White's side. Waits its turn behind, and stops, any live
   * search, so one engine can do both. Fails with EngineWithheld for a position the engine is off for (fair play).
   */
  evaluate(fen: string): Promise<PositionEval> {
    return this.enqueue(async () => {
      await this.halt()
      await assertEngineAllowed(fen)
      this.setLines(REVIEW_LINES)
      const toMove = fen.split(' ')[1] === 'b' ? 'b' : 'w'
      // The latest score of each line, with the depth it came from
      const found: { score: Score; depth: number }[] = []
      this.worker.postMessage(`position fen ${fen}`)
      const done = await this.until(`go depth ${DEPTH} movetime ${MAX_MS}`, (line) => {
        if (line.startsWith('info') && !line.includes(' upperbound') && !line.includes(' lowerbound')) {
          const score = scoreFromInfo(line, toMove)
          const rank = Number(/\bmultipv (\d+)/.exec(line)?.[1] ?? 1)
          if (score && rank <= REVIEW_LINES) found[rank - 1] = { score, depth: Number(/\bdepth (\d+)/.exec(line)?.[1] ?? 0) }
        }
        return line.startsWith('bestmove')
      })
      const best = done.split(' ')[1]
      const [first, second] = found
      return {
        score: first?.score ?? { cp: 0 },
        best: best && best !== '(none)' ? best : null,
        // Searched as deep as the first line, or one less when time ran out in between
        second: second && first && second.depth >= first.depth - 1 ? second.score : null,
      }
    })
  }

  stop() {
    this.worker.postMessage('stop')
  }

  /**
   * Searches `fen` until `depth`, calling `onLine` every time one of the best `lines` continuations
   * improves. A new call stops the previous search first, so the newest position always wins. Fails with
   * EngineWithheld for a position the engine is off for (fair play), after stopping the previous search.
   */
  analyse(fen: string, onLine: (line: EngineLine) => void, { depth = LIVE_DEPTH, lines = LIVE_LINES } = {}): Promise<void> {
    return this.enqueue(async () => {
      await this.halt()
      await assertEngineAllowed(fen)
      this.setLines(lines)
      const toMove = fen.split(' ')[1] === 'b' ? 'b' : 'w'
      this.worker.postMessage(`position fen ${fen}`)
      const search = this.until(`go depth ${depth}`, (line) => {
        const info = parseInfoLine(line, toMove)
        if (info) onLine(info)
        return line.startsWith('bestmove')
      })
      this.search = search
      search.then(
        () => this.search === search && (this.search = null),
        () => this.search === search && (this.search = null),
      )
    })
  }

  /** Runs engine commands one job at a time, in order. */
  private enqueue<T>(job: () => Promise<T>): Promise<T> {
    const next = this.queue.then(job)
    this.queue = next.then(
      () => {},
      () => {},
    )
    return next
  }

  private setLines(lines: number) {
    if (lines === this.multiPv) return
    this.worker.postMessage(`setoption name MultiPV value ${lines}`)
    this.multiPv = lines
  }

  /** Stops the live search, if any, and waits until the engine has really stopped. */
  async halt() {
    const running = this.search
    if (!running) return
    this.worker.postMessage('stop')
    await running.catch(() => {})
  }

  /** Stops the engine for good: a search still waiting, and any asked for later, fail instead of hanging. */
  terminate() {
    this.terminated = true
    this.lines = []
    this.worker.terminate()
    this.failure?.(new Error('Engine stopped'))
    this.failure = null
  }

  /** Sends a command and resolves with the first line that `done` accepts. */
  private until(command: string, done: (line: string) => boolean): Promise<string> {
    return new Promise((resolve, reject) => {
      if (this.terminated) {
        reject(new Error('Engine stopped'))
        return
      }
      const listener = (line: string) => {
        if (done(line.trim())) {
          this.lines = this.lines.filter((l) => l !== listener)
          this.failure = null
          resolve(line.trim())
        }
      }
      this.lines.push(listener)
      this.failure = reject
      this.worker.postMessage(command)
    })
  }
}
