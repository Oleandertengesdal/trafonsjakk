import { afterEach, beforeEach, describe, expect, it } from 'vitest'
import { resetTitle, setTitlePrefix, setWaitingCount } from './documentTitle'

describe('documentTitle', () => {
  beforeEach(() => {
    document.title = 'Trafonsjakk'
    resetTitle()
  })
  afterEach(() => resetTitle())

  it('puts the number of things waiting first, like other sites do', () => {
    setWaitingCount(2)
    expect(document.title).toBe('(2) Trafonsjakk')
    setWaitingCount(0)
    expect(document.title).toBe('Trafonsjakk')
  })

  it('combines with a page’s own prefix, whichever changes first', () => {
    setTitlePrefix('Your move')
    expect(document.title).toBe('Your move · Trafonsjakk')
    setWaitingCount(1)
    expect(document.title).toBe('(1) Your move · Trafonsjakk')
    setTitlePrefix(null)
    expect(document.title).toBe('(1) Trafonsjakk')
  })
})
