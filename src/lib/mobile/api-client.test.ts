import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'
import { IDEMPOTENCY_KEY_HEADER } from '@/lib/api/idempotency'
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

  it('ignores a delayed 401 from an older or pre-pairing request after a new token is paired', async () => {
    let resolveDelayed!: (res: Response) => void
    const delayedPromise = new Promise<Response>((resolve) => {
      resolveDelayed = resolve
    })
    vi.stubGlobal('fetch', vi.fn().mockReturnValueOnce(delayedPromise))

    // Request starts with old token `device-token-123`
    const inFlight = apiClient('/api/settings')

    // User pairs a brand-new token while the old request is still in flight
    setDeviceToken('newly-paired-token-999')
    resetAuthRedirectGuard()

    // Old request finishes with confirmed 401 DEVICE_REVOKED
    resolveDelayed(
      jsonResponse({ error: 'Device revoked.', code: 'DEVICE_REVOKED' }, 401),
    )

    await expect(inFlight).rejects.toSatisfy(
      (err: unknown) =>
        err instanceof ApiClientError &&
        err.code === 'STALE_AUTH_RESPONSE' &&
        err.isAuthLoss === false,
    )

    // Newly paired token MUST remain intact and no redirect occurs
    expect(getDeviceToken()).toBe('newly-paired-token-999')
    expect(navigatedPaths).toEqual([])
  })

  it('validateStoredDeviceToken does not erase a newer token when a delayed 401 arrives', async () => {
    let resolveDelayed!: (res: Response) => void
    vi.stubGlobal(
      'fetch',
      vi.fn().mockReturnValueOnce(
        new Promise<Response>((resolve) => {
          resolveDelayed = resolve
        }),
      ),
    )

    const validation = validateStoredDeviceToken('old-token-1')
    // Newer token saved while validation is in flight
    setDeviceToken('newer-token-2')

    resolveDelayed(
      jsonResponse({ error: 'Device revoked.', code: 'DEVICE_REVOKED' }, 401),
    )

    expect(await validation).toBe('revoked')
    expect(getDeviceToken()).toBe('newer-token-2')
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

  it('does NOT clear session, redirect, or say session expired on unconfirmed 401', async () => {
    vi.stubGlobal(
      'fetch',
      vi.fn().mockResolvedValue(new Response('<html>401 Proxy Auth</html>', { status: 401 })),
    )

    await expect(apiClient('/api/log')).rejects.toSatisfy(
      (err: unknown) =>
        err instanceof ApiClientError &&
        err.status === 401 &&
        err.isAuthLoss === false &&
        !/session has expired/i.test(err.message),
    )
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

  it('leaves device token and navigation intact for 400, 403, 404, 409, 500, and 503 errors and forwards Idempotency-Key', async () => {
    const scenarios = [
      { status: 400, code: 'VALIDATION_ERROR', kind: 'validation', retryable: false },
      { status: 403, code: 'FORBIDDEN', kind: 'permission', retryable: false },
      { status: 404, code: 'NOT_FOUND', kind: 'not_found', retryable: false },
      { status: 409, code: 'CONFLICT', kind: 'conflict', retryable: false },
      { status: 500, code: 'DATABASE_ERROR', kind: 'server', retryable: true },
      { status: 503, code: 'SERVICE_UNAVAILABLE', kind: 'server', retryable: true },
    ] as const

    for (const s of scenarios) {
      const fetchSpy = vi
        .fn()
        .mockResolvedValue(jsonResponse({ error: `Message for ${s.status}`, code: s.code }, s.status))
      vi.stubGlobal('fetch', fetchSpy)

      await expect(
        apiClient('/api/log', { method: 'POST', body: {}, idempotencyKey: 'idem-test-1234' }),
      ).rejects.toSatisfy(
        (err: unknown) =>
          err instanceof ApiClientError &&
          err.status === s.status &&
          err.code === s.code &&
          err.kind === s.kind &&
          err.retryable === s.retryable &&
          err.isAuthLoss === false,
      )

      const sentHeaders = fetchSpy.mock.calls[0][1].headers as Record<string, string>
      expect(sentHeaders[IDEMPOTENCY_KEY_HEADER]).toBe('idem-test-1234')
      expect(getDeviceToken()).toBe('device-token-123')
      expect(navigatedPaths).toEqual([])
    }
  })

  it('never leaks raw database messages (table/column/permission/5xx text) to mobile users', async () => {
    const leakyPayloads = [
      { status: 403, body: { error: 'permission denied for table daily_log', code: 'FORBIDDEN' } },
      { status: 400, body: { error: 'column user_id does not exist', code: 'VALIDATION_ERROR' } },
      { status: 500, body: { error: 'ERROR: relation "daily_log" violates row-level security', code: 'DATABASE_ERROR' } },
      { status: 503, body: { error: 'some internal upstream database node message', code: 'SERVICE_UNAVAILABLE' } },
    ]

    for (const c of leakyPayloads) {
      vi.stubGlobal('fetch', vi.fn().mockResolvedValue(jsonResponse(c.body, c.status)))
      await expect(apiClient('/api/log')).rejects.toSatisfy(
        (err: unknown) =>
          err instanceof ApiClientError &&
          !err.message.includes('daily_log') &&
          !err.message.includes('user_id') &&
          !err.message.includes('upstream database'),
      )
      expect(getDeviceToken()).toBe('device-token-123')
      expect(navigatedPaths).toEqual([])
    }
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

  it('shows the message of a food provider outage', async () => {
    vi.stubGlobal('fetch', vi.fn().mockResolvedValue(
      jsonResponse({ error: 'Food databases are unavailable.', code: 'PROVIDER_UNAVAILABLE' }, 503),
    ))

    await expect(apiClient('/api/foods/search?q=oats')).rejects.toMatchObject({
      message: 'Food databases are unavailable.',
      retryable: true,
    })
  })

  it('validateStoredDeviceToken only clears stored token on confirmed auth loss, not 503 or offline', async () => {
    vi.stubGlobal(
      'fetch',
      vi.fn().mockResolvedValue(
        jsonResponse({ error: 'Service unavailable', code: 'SERVICE_UNAVAILABLE' }, 503),
      ),
    )
    expect(await validateStoredDeviceToken('device-token-123')).toBe('transient_error')
    expect(getDeviceToken()).toBe('device-token-123')

    vi.stubGlobal('fetch', vi.fn().mockRejectedValue(new TypeError('Failed to fetch')))
    expect(await validateStoredDeviceToken('device-token-123')).toBe('transient_error')
    expect(getDeviceToken()).toBe('device-token-123')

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
