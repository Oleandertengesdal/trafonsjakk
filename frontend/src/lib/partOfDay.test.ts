import { describe, expect, it } from 'vitest'
import { partOfDay } from './partOfDay'

const at = (h: number, m = 0) => new Date(2026, 11, 8, h, m).getTime()

describe('partOfDay', () => {
  it('says morning from five until ten', () => {
    expect(partOfDay(at(5))).toBe('morning')
    expect(partOfDay(at(9, 59))).toBe('morning')
  })
  it('says day from ten until five in the afternoon', () => {
    expect(partOfDay(at(10))).toBe('day')
    expect(partOfDay(at(16, 59))).toBe('day')
  })
  it('says evening from five until eleven', () => {
    expect(partOfDay(at(17))).toBe('evening')
    expect(partOfDay(at(22, 59))).toBe('evening')
  })
  it('says night from eleven until five', () => {
    expect(partOfDay(at(23))).toBe('night')
    expect(partOfDay(at(0))).toBe('night')
    expect(partOfDay(at(4, 59))).toBe('night')
  })
})
