import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'
import { pushApi } from '../api/endpoints'
import { isIos, keyBytes, resumeAfterLogin, stopForLogout } from './push'

vi.mock('../api/endpoints', () => ({ pushApi: { key: vi.fn(), subscribe: vi.fn(), unsubscribe: vi.fn() } }))

describe('push helpers', () => {
  it('turns a base64url key into bytes', () => {
    expect(Array.from(keyBytes('AQID_-8'))).toEqual([1, 2, 3, 255, 239])
    expect(keyBytes('BAAA').length).toBe(3)
  })

  it('knows an iPhone or iPad when it sees one', () => {
    const nav = (userAgent: string, platform = '', maxTouchPoints = 0) => ({ userAgent, platform, maxTouchPoints }) as Navigator
    expect(isIos(nav('Mozilla/5.0 (iPhone; CPU iPhone OS 18_0 like Mac OS X)'))).toBe(true)
    expect(isIos(nav('Mozilla/5.0 (Macintosh; Intel Mac OS X 10_15_7)', 'MacIntel', 5))).toBe(true)
    expect(isIos(nav('Mozilla/5.0 (Macintosh; Intel Mac OS X 10_15_7)', 'MacIntel', 0))).toBe(false)
    expect(isIos(nav('Mozilla/5.0 (Linux; Android 15; Pixel 9)'))).toBe(false)
  })
})

describe('push notifications when logging out and in', () => {
  /** A browser that can do push; `sub` is its subscription, if any. */
  const browser = { sub: null as null | { endpoint: string }, unsubscribed: 0, permission: 'granted' }
  const subscription = (endpoint: string) => ({
    endpoint,
    options: { applicationServerKey: null },
    toJSON: () => ({ keys: { p256dh: 'p', auth: 'a' } }),
    unsubscribe: async () => {
      browser.sub = null
      browser.unsubscribed++
      return true
    },
  })

  beforeEach(() => {
    Object.assign(browser, { sub: subscription('https://push.example/1'), unsubscribed: 0, permission: 'granted' })
    const pushManager = {
      getSubscription: async () => browser.sub,
      subscribe: async () => (browser.sub = subscription('https://push.example/2')),
    }
    Object.defineProperty(navigator, 'serviceWorker', { configurable: true, value: { getRegistration: async () => ({ pushManager }) } })
    vi.stubGlobal('Notification', { get permission() { return browser.permission }, requestPermission: vi.fn(async () => browser.permission) })
    vi.mocked(pushApi.key).mockReset().mockResolvedValue({ publicKey: 'AQID' })
    vi.mocked(pushApi.subscribe).mockReset().mockResolvedValue(undefined)
    vi.mocked(pushApi.unsubscribe).mockReset().mockResolvedValue(undefined)
  })
  afterEach(() => {
    vi.useRealTimers()
    vi.unstubAllGlobals()
    Reflect.deleteProperty(navigator, 'serviceWorker')
  })

  it('stops them on logout, here and on the server', async () => {
    await stopForLogout(1)
    expect(pushApi.unsubscribe).toHaveBeenCalledWith('https://push.example/1')
    expect(browser.sub).toBeNull()
  })

  it('stops them here even when the server cannot be told, without holding up the logout', async () => {
    vi.useFakeTimers()
    vi.mocked(pushApi.unsubscribe).mockReturnValue(new Promise(() => {}))
    const done = vi.fn()
    void stopForLogout(1).then(done)
    await vi.advanceTimersByTimeAsync(1_900)
    expect(browser.sub).toBeNull()
    expect(done).not.toHaveBeenCalled()
    await vi.advanceTimersByTimeAsync(200)
    expect(done).toHaveBeenCalled()
  })

  it('brings them back for the same person, not for someone else', async () => {
    await stopForLogout(1)
    await resumeAfterLogin(2)
    expect(pushApi.subscribe).not.toHaveBeenCalled()
    await resumeAfterLogin(1)
    expect(pushApi.subscribe).toHaveBeenCalledWith({ endpoint: 'https://push.example/2', keys: { p256dh: 'p', auth: 'a' } })
  })

  it('leaves them off for someone who had them off, or has blocked them since', async () => {
    browser.sub = null
    await stopForLogout(1)
    await resumeAfterLogin(1)
    expect(pushApi.subscribe).not.toHaveBeenCalled()
    browser.sub = subscription('https://push.example/1')
    await stopForLogout(1)
    browser.permission = 'denied'
    await resumeAfterLogin(1)
    expect(pushApi.subscribe).not.toHaveBeenCalled()
    expect(Notification.requestPermission).not.toHaveBeenCalled()
  })

  it('does nothing in a browser without push', async () => {
    Reflect.deleteProperty(navigator, 'serviceWorker')
    await expect(stopForLogout(1)).resolves.toBeUndefined()
  })
})
