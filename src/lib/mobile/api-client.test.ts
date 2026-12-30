import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'
import {
  ApiClientError,
  apiClient,
  resetAuthRedirectGuard,
  setApiClientNavigator,
  validateStoredDeviceToken,
} from './api-client'
import { getDeviceToken, setDeviceToken } from './token-store'

function setupBrowserEnv(pathname = '/track') {
  const storage = new Map<string, string>()
  let cookieJar = ''

  const localStorageMock = {
    getItem: (key: string) => storage.get(key) ?? null,
    setItem: (key: string, value: string) => {
      storage.set(key, value)
    },
    removeItem: (key: string) => {
      storage.delete(key)
    },
    clear: () => {
      storage.clear()
    },
  }

  const documentMock = {
    get cookie() {
      return cookieJar
    },
    set cookie(val: string) {
      if (val.includes('max-age=0')) {
        cookieJar = ''
      } else {
        cookieJar = val.split(';')[0]
      }
    },
  }

  const windowMock = {
    location: {
      pathname,
      href: `https://fitnessmage.test${pathname}`,
      assign: vi.fn(),
    },
  }

  vi.stubGlobal('window', windowMock)
  vi.stubGlobal('localStorage', localStorageMock)
  vi.stubGlobal('document', documentMock)

  return { storage, windowMock }
}

function jsonResponse(body: unknown, status: number): Response {
  return new Response(JSON.stringify(body), {
    status,
    headers: { 'Content-Type': 'application/json' },
  })
}

describe('mobile apiClient session vs request failure handling', () => {
  const navigatedPaths: string[] = []

  beforeEach(() => {
    navigatedPaths.length = 0
    resetAuthRedirectGuard()
    setApiClientNavigator((path) => {
      navigatedPaths.push(path)
    })
    setupBrowserEnv('/track')
    setDeviceToken('device-token-123')
  })

  afterEach(() => {
    setApiClientNavigator(null)
    vi.unstubAllGlobals()
    vi.restoreAllMocks()
  })

  it('clears token and initiates re-linking once on confirmed DEVICE_REVOKED across concurrent requests', async () => {
    vi.stubGlobal(
      'fetch',
      vi.fn().mockImplementation(async () =>
        jsonResponse(
          { error: 'This device is no longer linked. Please pair it again.', code: 'DEVICE_REVOKED' },
          401,
        ),
      ),
    )

    const results = await Promise.allSettled([
      apiClient('/api/log/daily?date=2026-04-01'),
      apiClient('/api/log?date=2026-04-01'),
      apiClient('/api/settings'),
    ])

    for (const r of results) {
      expect(r.status).toBe('rejected')
      if (r.status === 'rejected') {
        expect(r.reason).toBeInstanceOf(ApiClientError)
        expect(r.reason.isAuthLoss).toBe(true)
        expect(r.reason.code).toBe('DEVICE_REVOKED')
        expect(r.reason.status).toBe(401)
      }
    }

    expect(getDeviceToken()).toBeNull()
    expect(navigatedPaths).toEqual(['/link'])
  })

  it('clears token and redirects once on confirmed SESSION_EXPIRED, and re-arms after re-linking', async () => {
    vi.stubGlobal(
      'fetch',
      vi.fn().mockResolvedValue(
        jsonResponse({ error: 'Your session has expired.', code: 'SESSION_EXPIRED' }, 401),
      ),
    )

    await expect(apiClient('/api/settings')).rejects.toMatchObject({
      status: 401,
      code: 'SESSION_EXPIRED',
      isAuthLoss: true,
    })
    expect(getDeviceToken()).toBeNull()
    expect(navigatedPaths).toEqual(['/link'])

    // Simulate user pairing a new device in SPA without full reload
    setDeviceToken('new-token-456')
    resetAuthRedirectGuard()

    vi.stubGlobal(
      'fetch',
      vi.fn().mockResolvedValue(
        jsonResponse({ error: 'Device revoked.', code: 'DEVICE_REVOKED' }, 401),
      ),
    )

    await expect(apiClient('/api/settings')).rejects.toMatchObject({
      code: 'DEVICE_REVOKED',
      isAuthLoss: true,
    })
    expect(getDeviceToken()).toBeNull()
    expect(navigatedPaths).toEqual(['/link', '/link'])
  })

  it('does not redirect loop when already on /link', async () => {
    setupBrowserEnv('/link')
    setDeviceToken('revoked-token')
    vi.stubGlobal(
      'fetch',
      vi.fn().mockResolvedValue(
        jsonResponse({ error: 'Device revoked.', code: 'DEVICE_REVOKED' }, 401),
      ),
    )

    await expect(apiClient('/api/settings')).rejects.toMatchObject({ isAuthLoss: true })
    expect(getDeviceToken()).toBeNull()
    expect(navigatedPaths).toEqual([])
  })

  it('does NOT clear session or redirect on unconfirmed 401 (e.g. proxy HTML or INVALID_CREDENTIALS)', async () => {
    vi.stubGlobal(
      'fetch',
      vi.fn().mockResolvedValue(new Response('<html>401 Proxy Auth</html>', { status: 401 })),
    )

    await expect(apiClient('/api/log')).rejects.toMatchObject({
      status: 401,
      isAuthLoss: false,
    })
    expect(getDeviceToken()).toBe('device-token-123')
    expect(navigatedPaths).toEqual([])

    vi.stubGlobal(
      'fetch',
      vi.fn().mockResolvedValue(
        jsonResponse({ error: 'Invalid email or password.', code: 'INVALID_CREDENTIALS' }, 401),
      ),
    )

    await expect(apiClient('/api/auth/login', { method: 'POST', body: {} })).rejects.toMatchObject({
      status: 401,
      code: 'INVALID_CREDENTIALS',
      isAuthLoss: false,
    })
    expect(getDeviceToken()).toBe('device-token-123')
    expect(navigatedPaths).toEqual([])
  })

  it('leaves device token and navigation intact for 400, 403, 404, 409, 500, and 503 errors', async () => {
    const scenarios = [
      { status: 400, code: 'VALIDATION_ERROR', kind: 'validation', retryable: false },
      { status: 403, code: 'FORBIDDEN', kind: 'permission', retryable: false },
      { status: 404, code: 'NOT_FOUND', kind: 'not_found', retryable: false },
      { status: 409, code: 'CONFLICT', kind: 'conflict', retryable: false },
      { status: 500, code: 'DATABASE_ERROR', kind: 'server', retryable: true },
      { status: 503, code: 'SERVICE_UNAVAILABLE', kind: 'server', retryable: true },
    ] as const

    for (const s of scenarios) {
      vi.stubGlobal(
        'fetch',
        vi.fn().mockResolvedValue(jsonResponse({ error: `Message for ${s.status}`, code: s.code }, s.status)),
      )

      await expect(apiClient('/api/log', { method: 'POST', body: {} })).rejects.toSatisfy(
        (err: unknown) =>
          err instanceof ApiClientError &&
          err.status === s.status &&
          err.code === s.code &&
          err.kind === s.kind &&
          err.retryable === s.retryable &&
          err.isAuthLoss === false,
      )

      expect(getDeviceToken()).toBe('device-token-123')
      expect(navigatedPaths).toEqual([])
    }
  })

  it('sanitizes raw upstream DB/HTML error bodies on 5xx responses', async () => {
    vi.stubGlobal(
      'fetch',
      vi.fn().mockResolvedValue(
        jsonResponse(
          { error: 'ERROR: relation "daily_log" violates row-level security policy', code: 'DATABASE_ERROR' },
          500,
        ),
      ),
    )

    await expect(apiClient('/api/log')).rejects.toSatisfy(
      (err: unknown) =>
        err instanceof ApiClientError &&
        !err.message.includes('daily_log') &&
        !err.message.includes('row-level'),
    )
    expect(getDeviceToken()).toBe('device-token-123')
    expect(navigatedPaths).toEqual([])
  })

  it('handles disconnected phone (network TypeError) without clearing session or redirecting', async () => {
    vi.stubGlobal('fetch', vi.fn().mockRejectedValue(new TypeError('Failed to fetch')))

    await expect(apiClient('/api/log', { method: 'POST', body: { food_id: 'f1' } })).rejects.toSatisfy(
      (err: unknown) =>
        err instanceof ApiClientError &&
        err.kind === 'network' &&
        err.status === null &&
        err.code === 'NETWORK_ERROR' &&
        err.retryable === true &&
        err.isAuthLoss === false &&
        /connect/i.test(err.message),
    )

    expect(getDeviceToken()).toBe('device-token-123')
    expect(navigatedPaths).toEqual([])
  })

  it('validateStoredDeviceToken only clears stored token on confirmed auth loss, not 503 or offline', async () => {
    // 503 DB failure keeps token
    vi.stubGlobal(
      'fetch',
      vi.fn().mockResolvedValue(
        jsonResponse({ error: 'Service unavailable', code: 'SERVICE_UNAVAILABLE' }, 503),
      ),
    )
    expect(await validateStoredDeviceToken('device-token-123')).toBe('transient_error')
    expect(getDeviceToken()).toBe('device-token-123')

    // Offline keeps token
    vi.stubGlobal('fetch', vi.fn().mockRejectedValue(new TypeError('Failed to fetch')))
    expect(await validateStoredDeviceToken('device-token-123')).toBe('transient_error')
    expect(getDeviceToken()).toBe('device-token-123')

    // Confirmed 401 DEVICE_REVOKED clears token
    vi.stubGlobal(
      'fetch',
      vi.fn().mockResolvedValue(
        jsonResponse({ error: 'Device revoked', code: 'DEVICE_REVOKED' }, 401),
      ),
    )
    expect(await validateStoredDeviceToken('device-token-123')).toBe('revoked')
    expect(getDeviceToken()).toBeNull()
  })
})
