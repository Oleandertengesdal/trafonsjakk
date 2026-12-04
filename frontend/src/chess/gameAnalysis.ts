// The whole-game review: one engine evaluation of every position of a game, remembered on this device.
// Shared by the game viewer (through useStockfish) and the "Improve your game" page, which analyses
// several games one after another. Either way the result is saved with analysisApi.save(gameId, DEPTH, evals).
import { positions, terminalScore, type PositionEval } from './analysis'
import { DEPTH, type Engine } from './engine'

const PREFIX = 'tf-analysis:v1:'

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
    localStorage.setItem(cacheKey(sans), JSON.stringify(evals))
  } catch {
    // Storage full or blocked: the review still shows, it just isn't remembered
  }
}

/**
 * Evaluates every position of the game (`sans.length + 1` of them; a finished game's last position needs
 * no engine), calling `onProgress` with how many are done before each one. Returns null when `cancelled`
 * says so between positions. A review done on this device before comes back at once.
 */
export async function analyseGame(
  engine: Pick<Engine, 'evaluate'>,
  sans: string[],
  { onProgress, cancelled }: { onProgress?: (done: number) => void; cancelled?: () => boolean } = {},
): Promise<PositionEval[] | null> {
  const known = cachedEvals(sans)
  if (known) return known
  const out: PositionEval[] = []
  for (const p of positions(sans)) {
    if (cancelled?.()) return null
    onProgress?.(out.length)
    const final = terminalScore(p)
    out.push(final ? { score: final, best: null } : await engine.evaluate(p.fen))
  }
  if (cancelled?.()) return null
  remember(sans, out)
  return out
}
