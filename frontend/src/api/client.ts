// Fetch wrapper: same-origin cookies, CSRF header, and one silent refresh on 401.

import { reportServerError } from '../lib/errorReporting'

/**
 * An API failure. `code` is the server's stable error code (translated by `useErrorText`);
 * `message` is an English fallback for logs. `ref` is set on unexpected server errors: the code
 * to quote when reporting it, which finds the matching line in the server log.
 */
export class ApiError extends Error {
  readonly status: number
  readonly code: string | null
  readonly params: Record<string, unknown>
  readonly fieldErrors: Record<string, string>
  readonly fieldCodes: Record<string, string>
  readonly ref: string | null

  constructor(
    status: number,
    message: string,
    opts: {
      code?: string | null
      params?: Record<string, unknown>
      fieldErrors?: Record<string, string>
      fieldCodes?: Record<string, string>
      ref?: string | null
    } = {},
  ) {
    super(message)
    this.status = status
    this.code = opts.code ?? null
    this.params = opts.params ?? {}
    this.fieldErrors = opts.fieldErrors ?? {}
    this.fieldCodes = opts.fieldCodes ?? {}
    this.ref = opts.ref ?? null
  }
}

/** True when the server says the thing asked for doesn't exist (or never did). */
export function isNotFound(error: unknown): boolean {
  return error instanceof ApiError && error.status === 404
}

const CSRF_COOKIE = 'XSRF-TOKEN'
const UNSAFE = new Set(['POST', 'PUT', 'PATCH', 'DELETE'])
const NO_REFRESH = ['/api/auth/login', '/api/auth/register', '/api/auth/refresh', '/api/auth/csrf']

function readCookie(name: string): string | null {
  const match = document.cookie.split('; ').find((c) => c.startsWith(name + '='))
  return match ? decodeURIComponent(match.slice(name.length + 1)) : null
}

let csrfPromise: Promise<void> | null = null
/** Makes sure there is a CSRF cookie; `force` asks the server for a new one even if there is. */
async function ensureCsrf(force = false): Promise<void> {
  if (!force && readCookie(CSRF_COOKIE)) return
  // Cleared on failure too: a failed attempt (offline, server waking up) must not be reused forever.
  csrfPromise ??= fetch('/api/auth/csrf', { credentials: 'same-origin' })
    .then(() => undefined)
    .finally(() => {
      csrfPromise = null
    })
  return csrfPromise
}

/** The server's answer when another tab refreshed with the same token a moment earlier. */
const REFRESH_RACED = 'auth.refresh_raced'

async function errorCode(res: Response): Promise<string | null> {
  try {
    const body: unknown = await res.json()
    return typeof body === 'object' && body !== null && typeof (body as { code?: unknown }).code === 'string'
      ? (body as { code: string }).code
      : null
  } catch {
    return null
  }
}

/**
 * What came of refreshing the session: it's `ok`, or it's `over` (the server said so with a 401), or the server
 * couldn't say: it was asleep, broken or out of reach. Then nobody is signed out; the request fails with `error`,
 * which is worth another try, and the session is refreshed at the next one.
 */
type Refreshed = { kind: 'ok' } | { kind: 'over' } | { kind: 'unknown'; error: ApiError }

function postRefresh(): Promise<Response> {
  return fetch('/api/auth/refresh', {
    method: 'POST',
    credentials: 'same-origin',
    headers: { 'X-XSRF-TOKEN': readCookie(CSRF_COOKIE) ?? '' },
  })
}

let refreshPromise: Promise<Refreshed> | null = null
async function refreshSession(): Promise<Refreshed> {
  refreshPromise ??= (async () => {
    try {
      await ensureCsrf()
      let res = await postRefresh()
      if (res.status === 403) {
        // Refused for the CSRF token, not the session: once more with a new one
        await ensureCsrf(true)
        res = await postRefresh()
      }
      if (res.ok) return { kind: 'ok' }
      // Lost a race with another tab: its new cookies are in this browser too (or about to be), so the
      // session is fine. Give them a moment to land and let the caller retry instead of signing out.
      if (res.status === 401) {
        if ((await errorCode(res)) !== REFRESH_RACED) return { kind: 'over' }
        await new Promise((resolve) => setTimeout(resolve, 300))
        return { kind: 'ok' }
      }
      return { kind: 'unknown', error: await toError(res) }
    } catch {
      return { kind: 'unknown', error: new ApiError(0, 'Network error') }
    } finally {
      setTimeout(() => (refreshPromise = null), 0)
    }
  })()
  return refreshPromise
}

/** Called when the session is over (not when the server just couldn't be reached); the auth provider subscribes to it. */
let onSessionExpired: () => void = () => {}
export function setSessionExpiredHandler(fn: () => void) {
  onSessionExpired = fn
}

/** The CSRF token each response's request carried, to tell a stale token from a bad one. */
const sentTokens = new WeakMap<Response, string>()

async function send(path: string, init: RequestInit): Promise<Response> {
  const method = (init.method ?? 'GET').toUpperCase()
  const headers = new Headers(init.headers)
  headers.set('Accept', 'application/json')
  if (init.body && !headers.has('Content-Type')) headers.set('Content-Type', 'application/json')
  let token: string | null = null
  if (UNSAFE.has(method)) {
    await ensureCsrf()
    token = readCookie(CSRF_COOKIE) ?? ''
    headers.set('X-XSRF-TOKEN', token)
  }
  const res = await fetch(path, { ...init, method, headers, credentials: 'same-origin' })
  if (token !== null) sentTokens.set(res, token)
  return res
}

const isRecord = (v: unknown): v is Record<string, unknown> => typeof v === 'object' && v !== null && !Array.isArray(v)

async function toError(res: Response): Promise<ApiError> {
  let message = `HTTP ${res.status}`
  let code: string | null = null
  let params: Record<string, unknown> = {}
  let fieldErrors: Record<string, string> = {}
  let fieldCodes: Record<string, string> = {}
  let ref: string | null = null
  try {
    const body: unknown = await res.json()
    if (isRecord(body)) {
      if (typeof body.detail === 'string' && body.detail) message = body.detail
      if (typeof body.code === 'string') code = body.code
      if (isRecord(body.params)) params = body.params
      if (isRecord(body.errors)) fieldErrors = body.errors as Record<string, string>
      if (isRecord(body.errorCodes)) fieldCodes = body.errorCodes as Record<string, string>
      if (typeof body.ref === 'string' && /^[A-Z0-9]{4,12}$/.test(body.ref)) ref = body.ref
    }
  } catch {
    /* not JSON (e.g. a proxy error page) */
  }
  // A crash on the server (not a sleeping server, which answers 502–504 through the proxy)
  if (res.status === 500) reportServerError(500, res.url ? new URL(res.url).pathname : '', ref ?? undefined)
  return new ApiError(res.status, message, { code, params, fieldErrors, fieldCodes, ref })
}

export async function api<T>(path: string, init: RequestInit = {}): Promise<T> {
  let res: Response
  try {
    res = await send(path, init)
  } catch {
    throw new ApiError(0, 'Network error')
  }

  if (res.status === 401 && !NO_REFRESH.some((p) => path.startsWith(p))) {
    const refreshed = await refreshSession()
    if (refreshed.kind === 'unknown') throw refreshed.error
    if (refreshed.kind === 'over') {
      onSessionExpired()
    } else {
      try {
        res = await send(path, init)
      } catch {
        throw new ApiError(0, 'Network error')
      }
    }
  }
  if (res.status === 403 && UNSAFE.has((init.method ?? 'GET').toUpperCase())) {
    // Refused for the CSRF token (the cookie went missing, or the token sent was replaced on the way,
    // e.g. by a login in another tab): retry once with the current cookie, or a new one if it's the
    // same token that was just refused. Without this the user sees an error and has to do it again.
    const sent = sentTokens.get(res) ?? null
    const cookie = readCookie(CSRF_COOKIE)
    if (!cookie || (await errorCode(res.clone())) === 'csrf') {
      try {
        await ensureCsrf(!cookie || cookie === sent)
        res = await send(path, init)
      } catch {
        throw new ApiError(0, 'Network error')
      }
    }
  }
  if (!res.ok) throw await toError(res)
  if (res.status === 204) return undefined as T
  const text = await res.text()
  return (text ? JSON.parse(text) : undefined) as T
}

export const json = (body: unknown) => JSON.stringify(body)
