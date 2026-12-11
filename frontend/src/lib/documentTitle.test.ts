import { afterEach, beforeEach, describe, expect, it } from 'vitest'
import { resetTitle, setPageTitle, setTitlePrefix, setWaitingCount } from './documentTitle'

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

  it('names the page between the prefix and the site name', () => {
    setPageTitle('Alice v Bob')
    expect(document.title).toBe('Alice v Bob · Trafonsjakk')
    setTitlePrefix('Your move')
    setWaitingCount(2)
    expect(document.title).toBe('(2) Your move · Alice v Bob · Trafonsjakk')
  })

  it('a page leaving does not take away the next page’s name', () => {
    const leaveGames = setPageTitle('Games')
    const leaveRatings = setPageTitle('Ratings')
    leaveGames()
    expect(document.title).toBe('Ratings · Trafonsjakk')
    leaveRatings()
    expect(document.title).toBe('Trafonsjakk')
  })

  it('an empty name is no name', () => {
    setPageTitle('  ')
    expect(document.title).toBe('Trafonsjakk')
  })
})
