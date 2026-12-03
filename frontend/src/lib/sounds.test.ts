import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'

/** A stand-in for the browser's AudioContext that records the tones started. */
function fakeAudio(state: 'running' | 'suspended') {
  const started: number[] = []
  class FakeContext {
    state = state
    currentTime = 0
    destination = {}
    resume = vi.fn(async () => {
      this.state = 'running'
    })
    createOscillator() {
      const frequency = { setValueAtTime: vi.fn((f: number) => started.push(f)) }
      return { type: 'sine', frequency, connect: vi.fn(), start: vi.fn(), stop: vi.fn() }
    }
    createGain() {
      return { gain: { setValueAtTime: vi.fn(), exponentialRampToValueAtTime: vi.fn() }, connect: vi.fn() }
    }
  }
  vi.stubGlobal('AudioContext', FakeContext)
  return started
}

describe('sounds', () => {
  beforeEach(() => {
    vi.resetModules()
    localStorage.clear()
  })
  afterEach(() => vi.unstubAllGlobals())

  it('plays nothing until the page has been touched, then plays', async () => {
    const started = fakeAudio('suspended')
    const s = await import('./sounds')
    s.playMove()
    expect(started).toEqual([])
    s.unlockSound()
    await Promise.resolve()
    s.playMove()
    expect(started.length).toBeGreaterThan(0)
  })

  it('beeps three times for low time', async () => {
    const started = fakeAudio('running')
    const s = await import('./sounds')
    s.unlockSound()
    s.playLowTime()
    expect(started).toEqual([1040, 1040, 1040])
  })

  it('stays quiet when turned off, and remembers it', async () => {
    const started = fakeAudio('running')
    const s = await import('./sounds')
    s.unlockSound()
    expect(s.soundOn()).toBe(true)
    s.setSoundOn(false)
    expect(localStorage.getItem('tf-sound')).toBe('off')
    s.playMove()
    s.playLowTime()
    expect(started).toEqual([])
    s.setSoundOn(true)
    expect(s.soundOn()).toBe(true)
  })

  it('does nothing in a browser without Web Audio', async () => {
    vi.stubGlobal('AudioContext', undefined)
    const s = await import('./sounds')
    expect(() => {
      s.unlockSound()
      s.playMove()
    }).not.toThrow()
  })
})
