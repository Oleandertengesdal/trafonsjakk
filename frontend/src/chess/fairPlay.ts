// Fair play: no engine on a position that an online game being played is in, for the players or anyone else.
// The server lists those positions as opaque keys (GET /api/online/locked-positions: each active game's last
// three positions from the 8th half-move); useLockedPositions keeps that list here while an engine view is open,
// and Engine refuses a locked position before Stockfish sees it (assertEngineAllowed). Saved and cached
// evaluations of locked positions are hidden too (withheldEvals).
//
// Fails closed: until the first list has arrived nothing is evaluated ("checking"), and when asking fails
// (offline, server down) the engine stays off ("unavailable") until an answer comes again.
import { sha256Hex } from './sha256'

export type LockState =
  | { status: 'checking' }
  | { status: 'unavailable' }
  | { status: 'ready'; version: string; keys: ReadonlySet<string> }

/** What the engine may do with a position: run, or not and why. */
export type EngineAccess = 'open' | 'locked' | 'checking' | 'unavailable'

const keys = new Map<string, string>()

/**
 * The key the server uses for a position (no.trafonsjakk.chess.PositionKey): SHA-256 of the piece placement and
 * the side to move only, in hex, cut to 16 bytes. Castling rights, en passant and the move counters are left out,
 * so a rook shuffled out and back or another move order is the same position.
 */
export function positionKey(fen: string): string {
  const known = keys.get(fen)
  if (known) return known
  const [placement, side] = fen.trim().split(/\s+/)
  const key = sha256Hex(`${placement} ${side}`).slice(0, 32)
  if (keys.size > 5000) keys.clear()
  keys.set(fen, key)
  return key
}

// ---- the list, shared by every engine on the page ----------------------------------------------------------

let state: LockState = { status: 'checking' }
const listeners = new Set<() => void>()

export function getLocks(): LockState {
  return state
}

export function setLocks(next: LockState) {
  if (next === state) return
  if (next.status === state.status && (next.status !== 'ready' || (state.status === 'ready' && next.version === state.version))) return
  state = next
  for (const l of [...listeners]) l()
}

export function subscribeLocks(listener: () => void): () => void {
  listeners.add(listener)
  return () => listeners.delete(listener)
}

/** The list as the server sent it. */
export function readyLocks(version: string, list: string[]): LockState {
  return { status: 'ready', version, keys: new Set(list) }
}

// ---- the gate ----------------------------------------------------------------------------------------------

export function engineAccess(fen: string, locks: LockState = state): EngineAccess {
  if (locks.status !== 'ready') return locks.status
  return locks.keys.has(positionKey(fen)) ? 'locked' : 'open'
}

/** The engine was asked about a position it may not look at (see engineAccess). */
export class EngineWithheld extends Error {
  readonly reason: Exclude<EngineAccess, 'open'>
  constructor(reason: Exclude<EngineAccess, 'open'>) {
    super(`Engine withheld: ${reason}`)
    this.name = 'EngineWithheld'
    this.reason = reason
  }
}

/** How long a request to the engine waits for the first list before it gives up (fail closed). */
export const FIRST_LIST_WAIT_MS = 10_000

/**
 * Throws EngineWithheld unless the engine may look at `fen`. While the first list is still on its way it waits for
 * it (up to `wait` ms) rather than failing at once, so a job asked for just as the page opens still runs.
 */
export async function assertEngineAllowed(fen: string, wait = FIRST_LIST_WAIT_MS): Promise<void> {
  if (state.status === 'checking') await settled(wait)
  const access = engineAccess(fen)
  if (access !== 'open') throw new EngineWithheld(access)
}

/** The list once it's known (or known to be unavailable), waiting up to `ms` while it's being checked. */
export async function settledLocks(ms = FIRST_LIST_WAIT_MS): Promise<LockState> {
  if (state.status === 'checking') await settled(ms)
  return state
}

/** Resolves once the list is no longer being checked, or after `ms`. */
function settled(ms: number): Promise<void> {
  return new Promise((resolve) => {
    const done = () => {
      clearTimeout(timer)
      stop()
      resolve()
    }
    const timer = setTimeout(done, ms)
    const stop = subscribeLocks(() => state.status !== 'checking' && done())
  })
}

/**
 * Evaluations with those of positions the engine is off for replaced by null (`fens[i]` is the position of
 * `evals[i]`). Everything is withheld until the list is known.
 */
export function withheldEvals<T>(evals: readonly (T | null)[], fens: readonly string[], locks: LockState = state): (T | null)[] {
  return evals.map((e, i) => (e !== null && fens[i] !== undefined && engineAccess(fens[i], locks) === 'open' ? e : null))
}
