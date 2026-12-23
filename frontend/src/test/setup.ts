import '@testing-library/jest-dom/vitest'
import { cleanup } from '@testing-library/react'
import { afterEach, beforeEach } from 'vitest'
import { setLocks } from '../chess/fairPlay'
import { resetTitle } from '../lib/documentTitle'

// jsdom has no modal dialogs; enough of <dialog> for our Dialog component.
if (typeof HTMLDialogElement !== 'undefined' && !HTMLDialogElement.prototype.showModal) {
  HTMLDialogElement.prototype.showModal = function (this: HTMLDialogElement) {
    this.setAttribute('open', '')
  }
  HTMLDialogElement.prototype.close = function (this: HTMLDialogElement) {
    this.removeAttribute('open')
    this.dispatchEvent(new Event('close'))
  }
}

// jsdom has no layout; the chess board only needs the observer to exist.
if (typeof globalThis.ResizeObserver === 'undefined') {
  globalThis.ResizeObserver = class {
    observe() {}
    unobserve() {}
    disconnect() {}
  } as unknown as typeof ResizeObserver
}

// jsdom has had matchMedia since 31.1, and says "no preference" to reduced motion. Without it (as before, and in old
// browsers) nothing moves, so tests see each state at once. A test of motion puts its own in place.
Object.defineProperty(window, 'matchMedia', { configurable: true, writable: true, value: undefined })

export function clearCookies() {
  for (const c of document.cookie.split('; ')) {
    const name = c.split('=')[0]
    if (name) document.cookie = `${name}=; expires=Thu, 01 Jan 1970 00:00:00 GMT; path=/`
  }
}

beforeEach(() => {
  clearCookies()
  // Fair play: every test starts before the list of locked positions has come (chess/fairPlay.ts)
  setLocks({ status: 'checking' })
  try {
    localStorage.clear()
  } catch {
    /* ignore */
  }
})

afterEach(() => {
  cleanup()
  // The tab title is put together from parts kept between renders: start each test from scratch
  resetTitle()
})
