import { useEffect, useSyncExternalStore } from 'react'
import { useQuery } from '@tanstack/react-query'
import { onlineApi } from '../api/endpoints'
import { getLocks, readyLocks, setLocks, subscribeLocks, type LockState } from './fairPlay'

export const LOCKED_KEY = ['online', 'locked-positions'] as const
/** How often an open engine view asks again: a position unlocks (or locks) within this long. */
export const LOCKED_POLL_MS = 15_000

/**
 * Keeps the list of positions the engine is off for (chess/fairPlay.ts) up to date while `active`: an engine
 * view is open or about to start one. Returns the list as it stands, for showing why the engine is off.
 */
export function useLockedPositions(active: boolean): LockState {
  const q = useQuery({
    queryKey: LOCKED_KEY,
    queryFn: () => onlineApi.lockedPositions(),
    enabled: active,
    refetchInterval: active ? LOCKED_POLL_MS : false,
    staleTime: 5_000,
    retry: (failures) => failures < 2,
    retryDelay: 500,
  })
  const { data, isError, fetchStatus } = q
  useEffect(() => {
    if (!active) return
    // Fail closed: an error (or no network at all) keeps the engine off, even with an older list at hand
    if (isError) setLocks({ status: 'unavailable' })
    else if (data) setLocks(readyLocks(data.version, data.keys))
    else setLocks(fetchStatus === 'paused' ? { status: 'unavailable' } : { status: 'checking' })
  }, [active, data, isError, fetchStatus])
  return useSyncExternalStore(subscribeLocks, getLocks)
}
