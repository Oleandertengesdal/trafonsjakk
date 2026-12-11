import { QueryClient } from '@tanstack/react-query'
import { describe, expect, it, vi } from 'vitest'
import { optimistic } from './optimistic'

describe('optimistic', () => {
  it('changes the cache at once and keeps the change when the server agrees', async () => {
    const qc = new QueryClient()
    qc.setQueryData(['invites'], [1, 2, 3])
    let finish: (v: string) => void = () => {}
    const done = optimistic<number[], string>(qc, ['invites'], (xs) => xs.filter((x) => x !== 2), () => new Promise((r) => (finish = r)))
    await vi.waitFor(() => expect(qc.getQueryData(['invites'])).toEqual([1, 3]))
    finish('ok')
    await expect(done).resolves.toBe('ok')
    expect(qc.getQueryData(['invites'])).toEqual([1, 3])
  })

  it('puts it back when the server says no, and passes the error on', async () => {
    const qc = new QueryClient()
    qc.setQueryData(['invites'], [1, 2, 3])
    const refused = new Error('refused')
    await expect(optimistic<number[], void>(qc, ['invites'], (xs) => xs.slice(1), () => Promise.reject(refused))).rejects.toBe(refused)
    expect(qc.getQueryData(['invites'])).toEqual([1, 2, 3])
  })

  it('fetches again afterwards either way', async () => {
    const qc = new QueryClient()
    qc.setQueryData(['invites'], [1])
    const invalidate = vi.spyOn(qc, 'invalidateQueries')
    await optimistic<number[], void>(qc, ['invites'], () => [], () => Promise.resolve())
    expect(invalidate).toHaveBeenCalledWith({ queryKey: ['invites'] })
  })
  it('a poll that lands while the request is on its way does not bring the row back', async () => {
    const qc = new QueryClient()
    let server = [1, 2, 3]
    qc.setQueryData(['lobby'], server)
    let finish: () => void = () => {}
    const done = optimistic<number[], void>(qc, ['lobby'], (xs) => xs.filter((x) => x !== 2), () => new Promise<void>((r) => (finish = r)))
    await vi.waitFor(() => expect(qc.getQueryData(['lobby'])).toEqual([1, 3]))
    // The poll answers with the old list: the server hasn't handled the decline yet
    await qc.fetchQuery({ queryKey: ['lobby'], queryFn: () => server, staleTime: 0 })
    expect(qc.getQueryData(['lobby'])).toEqual([1, 3])
    server = [1, 3]
    finish()
    await done
    expect(qc.getQueryData(['lobby'])).toEqual([1, 3])
  })

  it("two declines at once: the first one's ending doesn't bring the second back", async () => {
    const qc = new QueryClient()
    qc.setQueryData(['lobby'], [1, 2, 3])
    let finishA: () => void = () => {}
    let failB: (e: Error) => void = () => {}
    const a = optimistic<number[], void>(qc, ['lobby'], (xs) => xs.filter((x) => x !== 1), () => new Promise<void>((r) => (finishA = r)))
    const b = optimistic<number[], void>(qc, ['lobby'], (xs) => xs.filter((x) => x !== 2), () => new Promise<void>((_, rej) => (failB = rej)))
    await vi.waitFor(() => expect(qc.getQueryData(['lobby'])).toEqual([3]))
    const invalidate = vi.spyOn(qc, 'invalidateQueries')
    finishA()
    await a
    expect(qc.getQueryData(['lobby'])).toEqual([3])
    expect(invalidate).not.toHaveBeenCalled()
    failB(new Error('refused'))
    await expect(b).rejects.toThrow('refused')
    expect(qc.getQueryData(['lobby'])).toEqual([2, 3])
    expect(invalidate).toHaveBeenCalledWith({ queryKey: ['lobby'] })
  })
})
