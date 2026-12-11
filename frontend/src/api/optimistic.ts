// Optimistic updates with rollback, for actions whose result we can predict (a challenge declined disappears,
// a revoked invite code disappears). The screen changes at once; if the server says no, it goes back to how
// it was and the caller says why. Afterwards the query is fetched again, so it ends up right.
//
// Several changes can be on their way to the same query at once, and the query may be polled meanwhile (the
// lobby is, every few seconds). So per query we keep the last data from the server and the changes made on
// top of it: data that arrives is shown with the changes still applied, a refused change is dropped and the
// rest stay, and a change the server accepted stays applied until the next fetch, which then includes it.
import { hashKey, type QueryClient, type QueryKey } from '@tanstack/react-query'

type Change = { apply: (data: unknown) => unknown; done: boolean }
type Pending = { base: unknown; changes: Change[]; stop: () => void }

const pendingByClient = new WeakMap<QueryClient, Map<string, Pending>>()

function show(qc: QueryClient, key: QueryKey, p: Pending) {
  let data = p.base
  if (data !== undefined) for (const c of p.changes) data = c.apply(data)
  qc.setQueryData(key, data)
}

export async function optimistic<T, R>(
  qc: QueryClient,
  key: QueryKey,
  change: (current: T) => T,
  action: () => Promise<R>,
): Promise<R> {
  // A fetch already on its way would answer with the old state
  await qc.cancelQueries({ queryKey: key })
  const hash = hashKey(key)
  let byKey = pendingByClient.get(qc)
  if (!byKey) pendingByClient.set(qc, (byKey = new Map()))
  let p = byKey.get(hash)
  if (!p) {
    const fresh: Pending = { base: qc.getQueryData(key), changes: [], stop: () => {} }
    // Data fetched from the server becomes the new base; changes the server has already accepted are in it
    fresh.stop = qc.getQueryCache().subscribe((event) => {
      if (event.query.queryHash !== hash || event.type !== 'updated') return
      const a = event.action
      if (a.type !== 'success' || a.manual) return
      fresh.base = a.data
      fresh.changes = fresh.changes.filter((c) => !c.done)
      show(qc, key, fresh)
    })
    byKey.set(hash, fresh)
    p = fresh
  }
  const mine: Change = { apply: change as (data: unknown) => unknown, done: false }
  p.changes.push(mine)
  show(qc, key, p)

  const settle = () => {
    if (p.changes.some((c) => !c.done)) return
    // Nothing left on its way: fetch the truth, then forget this query
    p.stop()
    byKey.delete(hash)
    void qc.invalidateQueries({ queryKey: key })
  }
  try {
    const result = await action()
    mine.done = true
    settle()
    return result
  } catch (e) {
    p.changes = p.changes.filter((c) => c !== mine)
    show(qc, key, p)
    settle()
    throw e
  }
}
