import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'
import { createClient as createRealSupabaseClient } from '@supabase/supabase-js'
import { AuthError, ServiceError } from '@/lib/api/errors'

const mockCreateClient = vi.fn()
const mockCreateAdminClient = vi.fn()
const mockCreateUserClient = vi.fn()

vi.mock('@/lib/supabase/server', () => ({
  createClient: (...args: unknown[]) => mockCreateClient(...args),
}))

vi.mock('@/lib/supabase/admin', () => ({
  createAdminClient: (...args: unknown[]) => mockCreateAdminClient(...args),
}))

vi.mock('@/lib/supabase/user-client', () => ({
  createUserClient: (...args: unknown[]) => mockCreateUserClient(...args),
}))

import { resolveUser } from './resolve-user'

function makeAdminMock(options: {
  selectResult?: { data: unknown; error: unknown; status?: number; count?: number | null }
  selectThrows?: Error
  updateThrows?: Error
}) {
  const updateEq = vi.fn(async () => {
    if (options.updateThrows) throw options.updateThrows
    return { data: null, error: null, status: 204 }
  })
  const limit = vi.fn(async () => {
    if (options.selectThrows) throw options.selectThrows
    const base = options.selectResult ?? { data: [], error: null, status: 200 }
    return {
      ...base,
      count:
        'count' in base
          ? base.count
          : Array.isArray(base.data)
            ? base.data.length
            : null,
    }
  })

  return {
    from: vi.fn(() => ({
      select: vi.fn(() => ({
        eq: vi.fn(() => ({
          limit,
        })),
      })),
      update: vi.fn(() => ({
        eq: updateEq,
      })),
    })),
    _spies: { limit, updateEq },
  }
}

describe('resolveUser', () => {
  beforeEach(() => {
    vi.clearAllMocks()
    mockCreateUserClient.mockResolvedValue({ __client: 'user' })
    mockCreateClient.mockResolvedValue({
      auth: {
        getUser: vi.fn().mockResolvedValue({
          data: { user: null },
          error: { name: 'AuthSessionMissingError', message: 'Auth session missing!' },
        }),
      },
    })
  })

  afterEach(() => {
    vi.unstubAllGlobals()
  })

  it('authenticates via valid session cookie', async () => {
    mockCreateClient.mockResolvedValue({
      auth: {
        getUser: vi.fn().mockResolvedValue({
          data: { user: { id: 'user-1' } },
          error: null,
        }),
      },
    })

    const result = await resolveUser(new Request('http://localhost/api/settings'))
    expect(result).toEqual({
      userId: 'user-1',
      authMethod: 'session',
      supabase: expect.objectContaining({ auth: expect.anything() }),
    })
    // The web session queries with itself: no JWT is signed for it
    expect(mockCreateUserClient).not.toHaveBeenCalled()
  })

  it('authenticates via valid non-revoked device token and updates last_active_at', async () => {
    const admin = makeAdminMock({
      selectResult: {
        data: [{ user_id: 'user-2', revoked: false, expires_at: null }],
        error: null,
        status: 200,
      },
    })
    mockCreateAdminClient.mockReturnValue(admin)

    const result = await resolveUser(
      new Request('http://localhost/api/settings', {
        headers: { Authorization: 'Bearer valid-device-token' },
      }),
    )

    expect(result).toEqual({
      userId: 'user-2',
      authMethod: 'device-token',
      supabase: { __client: 'user' },
    })
    expect(admin._spies.updateEq).toHaveBeenCalledWith('token', 'valid-device-token')
  })

  it('reads a lowercase bearer scheme as a device token', async () => {
    const admin = makeAdminMock({
      selectResult: {
        data: [{ user_id: 'user-2', revoked: false, expires_at: null }],
        error: null,
        status: 200,
      },
    })
    mockCreateAdminClient.mockReturnValue(admin)

    const result = await resolveUser(
      new Request('http://localhost/api/settings', { headers: { Authorization: 'bearer lower' } }),
    )

    expect(result.authMethod).toBe('device-token')
    expect(admin._spies.updateEq).toHaveBeenCalledWith('token', 'lower')
  })

  it('uses a supplied device token over another account’s web session', async () => {
    mockCreateClient.mockResolvedValue({
      auth: {
        getUser: vi.fn().mockResolvedValue({ data: { user: { id: 'web-user-1' } }, error: null }),
      },
    })
    mockCreateAdminClient.mockReturnValue(
      makeAdminMock({
        selectResult: {
          data: [{ user_id: 'mobile-user', revoked: false, expires_at: null }],
          error: null,
          status: 200,
        },
      }),
    )

    const result = await resolveUser(
      new Request('http://localhost/api/log', {
        headers: { Authorization: 'Bearer mobile-token' },
      }),
    )

    expect(result).toMatchObject({ userId: 'mobile-user', authMethod: 'device-token' })
    expect(mockCreateClient).not.toHaveBeenCalled()
  })

  it('reports a revoked device even when a web session cookie exists', async () => {
    mockCreateClient.mockResolvedValue({
      auth: {
        getUser: vi.fn().mockResolvedValue({
          data: { user: { id: 'web-user-1' } },
          error: null,
        }),
      },
    })
    mockCreateAdminClient.mockReturnValue(
      makeAdminMock({
        selectResult: {
          data: [{ user_id: 'mobile-user', revoked: true, expires_at: null }],
          error: null,
          status: 200,
        },
      }),
    )

    await expect(
      resolveUser(
        new Request('http://localhost/api/auth/validate', {
          headers: { Authorization: 'Bearer revoked-mobile-token' },
        }),
      ),
    ).rejects.toSatisfy(
      (err: unknown) =>
        err instanceof AuthError && err.status === 401 && err.code === 'DEVICE_REVOKED',
    )
  })

  it('throws 401 AUTH_REQUIRED when neither session nor Bearer token is present', async () => {
    await expect(resolveUser(new Request('http://localhost/api/settings'))).rejects.toSatisfy(
      (err: unknown) =>
        err instanceof AuthError && err.status === 401 && err.code === 'AUTH_REQUIRED',
    )
  })

  it('throws 401 SESSION_EXPIRED for explicit expired session codes, and 503 for unrelated 403/config errors', async () => {
    mockCreateClient.mockResolvedValue({
      auth: {
        getUser: vi.fn().mockResolvedValue({
          data: { user: null },
          error: { code: 'session_expired', status: 401, message: 'JWT expired' },
        }),
      },
    })

    await expect(resolveUser(new Request('http://localhost/api/settings'))).rejects.toSatisfy(
      (err: unknown) =>
        err instanceof AuthError &&
        err.status === 401 &&
        err.code === 'SESSION_EXPIRED' &&
        !err.userMessage.includes('JWT'),
    )

    // Unrelated upstream 403 (e.g. WAF or bad API key) must NOT become SESSION_EXPIRED
    mockCreateClient.mockResolvedValue({
      auth: {
        getUser: vi.fn().mockResolvedValue({
          data: { user: null },
          error: { status: 403, message: 'Invalid API key or gateway forbidden' },
        }),
      },
    })

    await expect(resolveUser(new Request('http://localhost/api/settings'))).rejects.toSatisfy(
      (err: unknown) =>
        err instanceof ServiceError &&
        err.status === 503 &&
        err.code === 'SERVICE_UNAVAILABLE',
    )
  })

  it('throws 401 DEVICE_REVOKED when device token is revoked or confirmed absent (200 [])', async () => {
    mockCreateAdminClient.mockReturnValue(
      makeAdminMock({
        selectResult: {
          data: [{ user_id: 'user-2', revoked: true, expires_at: null }],
          error: null,
          status: 200,
        },
      }),
    )

    await expect(
      resolveUser(
        new Request('http://localhost/api/log', {
          headers: { Authorization: 'Bearer revoked-token' },
        }),
      ),
    ).rejects.toSatisfy(
      (err: unknown) =>
        err instanceof AuthError && err.status === 401 && err.code === 'DEVICE_REVOKED',
    )

    // Confirmed empty result (200 [])
    mockCreateAdminClient.mockReturnValue(
      makeAdminMock({
        selectResult: { data: [], error: null, status: 200 },
      }),
    )

    await expect(
      resolveUser(
        new Request('http://localhost/api/log', {
          headers: { Authorization: 'Bearer deleted-token' },
        }),
      ),
    ).rejects.toSatisfy(
      (err: unknown) =>
        err instanceof AuthError && err.status === 401 && err.code === 'DEVICE_REVOKED',
    )
  })

  it('throws 503 SERVICE_UNAVAILABLE (never 401) when real Supabase SDK receives 404 (empty or JSON array), 204, or 500 upstream responses', async () => {
    const createRealAdmin = (customFetch: typeof fetch) =>
      createRealSupabaseClient('http://supabase.test', 'service-role-key', {
        auth: { autoRefreshToken: false, persistSession: false },
        global: { fetch: customFetch },
      })

    // Upstream 404 with JSON array body (postgrest-js rewrites to status 200, data [], count null!)
    mockCreateAdminClient.mockReturnValue(
      createRealAdmin(
        async () =>
          new Response(JSON.stringify([]), {
            status: 404,
            headers: { 'Content-Type': 'application/json' },
          }),
      ),
    )
    await expect(
      resolveUser(
        new Request('http://localhost/api/log', {
          headers: { Authorization: 'Bearer valid-token' },
        }),
      ),
    ).rejects.toSatisfy(
      (err: unknown) =>
        err instanceof ServiceError && err.status === 503 && err.code === 'SERVICE_UNAVAILABLE',
    )

    // Upstream empty 404
    mockCreateAdminClient.mockReturnValue(
      createRealAdmin(async () => new Response(null, { status: 404 })),
    )
    await expect(
      resolveUser(
        new Request('http://localhost/api/log', {
          headers: { Authorization: 'Bearer valid-token' },
        }),
      ),
    ).rejects.toSatisfy(
      (err: unknown) =>
        err instanceof ServiceError && err.status === 503 && err.code === 'SERVICE_UNAVAILABLE',
    )

    // Upstream unexpected 204
    mockCreateAdminClient.mockReturnValue(
      createRealAdmin(async () => new Response(null, { status: 204 })),
    )
    await expect(
      resolveUser(
        new Request('http://localhost/api/log', {
          headers: { Authorization: 'Bearer valid-token' },
        }),
      ),
    ).rejects.toSatisfy(
      (err: unknown) =>
        err instanceof ServiceError && err.status === 503 && err.code === 'SERVICE_UNAVAILABLE',
    )

    // Upstream 500
    mockCreateAdminClient.mockReturnValue(
      createRealAdmin(async () => new Response('Internal Server Error', { status: 500 })),
    )
    await expect(
      resolveUser(
        new Request('http://localhost/api/log', {
          headers: { Authorization: 'Bearer valid-token' },
        }),
      ),
    ).rejects.toSatisfy(
      (err: unknown) =>
        err instanceof ServiceError && err.status === 503 && err.code === 'SERVICE_UNAVAILABLE',
    )

    // Confirmed 200 [] with Content-Range: */0 (exact count = 0) -> 401 DEVICE_REVOKED
    mockCreateAdminClient.mockReturnValue(
      createRealAdmin(
        async () =>
          new Response(JSON.stringify([]), {
            status: 200,
            headers: {
              'Content-Type': 'application/json',
              'Content-Range': '*/0',
            },
          }),
      ),
    )
    await expect(
      resolveUser(
        new Request('http://localhost/api/log', {
          headers: { Authorization: 'Bearer revoked-token' },
        }),
      ),
    ).rejects.toSatisfy(
      (err: unknown) =>
        err instanceof AuthError && err.status === 401 && err.code === 'DEVICE_REVOKED',
    )
  })

  it('throws 401 SESSION_EXPIRED when device token expires_at is in the past', async () => {
    mockCreateAdminClient.mockReturnValue(
      makeAdminMock({
        selectResult: {
          data: [
            {
              user_id: 'user-2',
              revoked: false,
              expires_at: new Date(Date.now() - 60_000).toISOString(),
            },
          ],
          error: null,
          status: 200,
        },
      }),
    )

    await expect(
      resolveUser(
        new Request('http://localhost/api/log', {
          headers: { Authorization: 'Bearer expired-token' },
        }),
      ),
    ).rejects.toSatisfy(
      (err: unknown) =>
        err instanceof AuthError && err.status === 401 && err.code === 'SESSION_EXPIRED',
    )
  })

  it('throws 503 SERVICE_UNAVAILABLE (never 401) on device_tokens database failure', async () => {
    mockCreateAdminClient.mockReturnValue(
      makeAdminMock({
        selectResult: {
          data: null,
          error: {
            code: '08006',
            message: 'connection to server at 127.0.0.1:54361 failed',
          },
          status: 503,
        },
      }),
    )

    await expect(
      resolveUser(
        new Request('http://localhost/api/log', {
          headers: { Authorization: 'Bearer valid-token' },
        }),
      ),
    ).rejects.toSatisfy(
      (err: unknown) =>
        err instanceof ServiceError &&
        err.status === 503 &&
        err.code === 'SERVICE_UNAVAILABLE' &&
        !err.userMessage.includes('54361') &&
        !err.userMessage.includes('device_tokens'),
    )
  })

  it('throws 503 SERVICE_UNAVAILABLE (never 401) when Supabase auth service is unreachable', async () => {
    mockCreateClient.mockResolvedValue({
      auth: {
        getUser: vi.fn().mockResolvedValue({
          data: { user: null },
          error: { name: 'AuthRetryableFetchError', status: 503, message: 'fetch failed' },
        }),
      },
    })

    await expect(resolveUser(new Request('http://localhost/api/settings'))).rejects.toSatisfy(
      (err: unknown) =>
        err instanceof ServiceError && err.status === 503 && err.code === 'SERVICE_UNAVAILABLE',
    )
  })

  it('still authenticates when non-fatal last_active_at update fails', async () => {
    const consoleSpy = vi.spyOn(console, 'error').mockImplementation(() => {})
    try {
      mockCreateAdminClient.mockReturnValue(
        makeAdminMock({
          selectResult: {
            data: [{ user_id: 'user-3', revoked: false, expires_at: null }],
            error: null,
            status: 200,
          },
          updateThrows: new Error('timeout updating last_active_at'),
        }),
      )

      const result = await resolveUser(
        new Request('http://localhost/api/log', {
          headers: { Authorization: 'Bearer valid-token' },
        }),
      )
      expect(result.userId).toBe('user-3')
      expect(result.authMethod).toBe('device-token')
    } finally {
      consoleSpy.mockRestore()
    }
  })

  it('throws 503 SERVICE_UNAVAILABLE (never 401) if createUserClient signing fails', async () => {
    mockCreateAdminClient.mockReturnValue(
      makeAdminMock({
        selectResult: {
          data: [{ user_id: 'user-4', revoked: false, expires_at: null }],
          error: null,
          status: 200,
        },
      }),
    )
    mockCreateUserClient.mockRejectedValue(new Error('SUPABASE_JWT_SECRET missing'))

    await expect(
      resolveUser(
        new Request('http://localhost/api/log', {
          headers: { Authorization: 'Bearer valid-token' },
        }),
      ),
    ).rejects.toSatisfy(
      (err: unknown) =>
        err instanceof ServiceError &&
        err.status === 503 &&
        err.code === 'SERVICE_UNAVAILABLE' &&
        !err.userMessage.includes('SUPABASE_JWT_SECRET'),
    )
  })
})
