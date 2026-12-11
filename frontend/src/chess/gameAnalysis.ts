// The whole-game review: one engine evaluation of every position of a game, remembered on this device.
// Shared by the game viewer (through useStockfish) and the "Improve your game" page, which analyses
// several games one after another. Either way the result is saved with analysisApi.save(gameId, DEPTH, evals).
// Positions the engine is off for (fair play, chess/fairPlay.ts) are left out: null, "not analysed".
import { positions, terminalScore, type PositionEval } from './analysis'
import { DEPTH, type Engine } from './engine'
import { assertEngineAllowed, EngineWithheld } from './fairPlay'

/** One evaluation per position; null for a position the engine is off for. */
export type ReviewEvals = (PositionEval | null)[]

/** v2: with the second-best score of every position (only moves). Reviews remembered as v1 are dropped. */
const PREFIX = 'tf-analysis:v2:'
const OLD_PREFIXES = ['tf-analysis:v1:']

/** A short, stable key for a move list (FNV-1a), so the same game isn't reviewed twice on this device. */
export function cacheKey(sans: string[]): string {
  let h = 0x811c9dc5
  const text = sans.join(' ')
  for (let i = 0; i < text.length; i++) {
    h ^= text.charCodeAt(i)
    h = Math.imul(h, 0x01000193)
  }
  return `${PREFIX}d${DEPTH}:${sans.length}:${(h >>> 0).toString(36)}`
}

/** The review of these moves done on this device before, if any. */
export function cachedEvals(sans: string[]): PositionEval[] | null {
  try {
    const raw = localStorage.getItem(cacheKey(sans))
    if (!raw) return null
    const evals = JSON.parse(raw) as PositionEval[]
    return Array.isArray(evals) && evals.length === sans.length + 1 ? evals : null
  } catch {
    return null
  }
}

function remember(sans: string[], evals: PositionEval[]) {
  try {
    for (let i = localStorage.length - 1; i >= 0; i--) {
      const k = localStorage.key(i)
      if (k && OLD_PREFIXES.some((p) => k.startsWith(p))) localStorage.removeItem(k)
    }
    localStorage.setItem(cacheKey(sans), JSON.stringify(evals))
  } catch {
    // Storage full or blocked: the review still shows, it just isn't remembered
  }
}

/**
 * Evaluates every position of the game (`sans.length + 1` of them; a finished game's last position needs
 * no engine), calling `onProgress` with how many are done before each one. Returns null when `cancelled`
 * says so between positions. A review done on this device before comes back at once; evaluations in `known`
 * (a review with gaps from before) aren't asked for again.
 * <p>
 * A position the engine is off for (fair play) is never sent to the engine: it comes back as null, and a
 * review with gaps isn't remembered on this device (the gaps are filled in once the positions are free).
 */
export async function analyseGame(
  engine: Pick<Engine, 'evaluate'>,
  sans: string[],
  { onProgress, cancelled, known }: { onProgress?: (done: number) => void; cancelled?: () => boolean; known?: ReviewEvals | null } = {},
): Promise<ReviewEvals | null> {
  const cached = cachedEvals(sans)
  if (cached) return cached
  const out: ReviewEvals = []
  for (const [i, p] of positions(sans).entries()) {
    if (cancelled?.()) return null
    onProgress?.(out.length)
    const final = terminalScore(p)
    if (final) out.push({ score: final, best: null })
    else if (known?.[i]) out.push(known[i])
    else out.push(await evaluateUnlessWithheld(engine, p.fen))
  }
  if (cancelled?.()) return null
  if (out.every((e) => e !== null)) remember(sans, out as PositionEval[])
  return out
}

async function evaluateUnlessWithheld(engine: Pick<Engine, 'evaluate'>, fen: string): Promise<PositionEval | null> {
  try {
    await assertEngineAllowed(fen)
    return await engine.evaluate(fen)
  } catch (e) {
    if (e instanceof EngineWithheld) return null
    throw e
  }
}

/**
 * Whether a review has the engine's second-best scores (asked for since only moves were added). A review
 * saved before has none anywhere; a new one has one wherever there was more than one legal move.
 */
export function hasSecond(evals: readonly (PositionEval | null)[]): boolean {
  return evals.some((e) => e?.second != null)
}

/**
 * An older review with the second-best scores of a newer one of the same game filled in, where both picked
 * the same best move (otherwise the two searches saw different things, and the older one is left as it was).
 * The scores themselves stay the older review's, so accuracy doesn't change.
 */
export function withSecond(older: readonly (PositionEval | null)[], newer: readonly (PositionEval | null)[]): (PositionEval | null)[] {
  return older.map((e, i) => {
    const n = newer[i]
    return e && e.second == null && n && n.best === e.best && n.second !== undefined ? { ...e, second: n.second } : e
  })
}
