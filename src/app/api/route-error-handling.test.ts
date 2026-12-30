import { beforeEach, describe, expect, it, vi } from 'vitest'
import { AuthError, ServiceError } from '@/lib/api/errors'

const mockResolveUser = vi.fn()
const mockCreateClient = vi.fn()
const mockCreateAdminClient = vi.fn()
const mockEnsureUserFood = vi.fn()

vi.mock('@/lib/auth/resolve-user', () => ({
  resolveUser: (...args: unknown[]) => mockResolveUser(...args),
}))

vi.mock('@/lib/supabase/server', () => ({
  createClient: (...args: unknown[]) => mockCreateClient(...args),
}))

vi.mock('@/lib/supabase/admin', () => ({
  createAdminClient: (...args: unknown[]) => mockCreateAdminClient(...args),
}))

vi.mock('@/lib/utils/ensure-user-food', () => ({
  ensureUserFood: (...args: unknown[]) => mockEnsureUserFood(...args),
}))

vi.mock('@/lib/api/rate-limit', () => ({
  pairingClaimLimiter: vi.fn().mockResolvedValue({ success: true }),
}))

import { POST as postLog } from '@/app/api/log/route'
import { PATCH as patchLogEntry, DELETE as deleteLogEntry } from '@/app/api/log/[id]/route'
import { POST as postFood } from '@/app/api/foods/route'
import { GET as validateAuth } from '@/app/api/auth/validate/route'
import { POST as claimPairing } from '@/app/api/auth/pairing/claim/route'
import { POST as postLogin } from '@/app/api/auth/login/route'

function createChain(terminalResult: unknown) {
  const promise = Promise.resolve(terminalResult)
  const handler: ProxyHandler<Record<string, unknown>> = {
    get(_target, prop) {
      if (prop === 'then') return promise.then.bind(promise)
      if (prop === 'catch') return promise.catch.bind(promise)
      if (prop === 'finally') return promise.finally.bind(promise)
      return vi.fn(() => proxy)
    },
  }
  const proxy = new Proxy({}, handler)
  return proxy
}

describe('API route error classification and sanitization', () => {
  beforeEach(() => {
    vi.clearAllMocks()
  })

  it('returns 400 VALIDATION_ERROR (never 401) for malformed JSON and invalid input', async () => {
    mockResolveUser.mockResolvedValue({
      userId: 'user-1',
      authMethod: 'device-token',
      supabase: { from: vi.fn() },
    })

    // Malformed JSON on POST /api/log
    const badJsonRes = await postLog(
      new Request('http://localhost/api/log', {
        method: 'POST',
        body: '{invalid json',
      }),
    )
    expect(badJsonRes.status).toBe(400)
    expect(await badJsonRes.json()).toMatchObject({ code: 'VALIDATION_ERROR' })

    // Invalid servings on PATCH /api/log/[id]
    const badServingsRes = await patchLogEntry(
      new Request('http://localhost/api/log/entry-1', {
        method: 'PATCH',
        body: JSON.stringify({ servings: -2 }),
      }),
      { params: Promise.resolve({ id: 'entry-1' }) },
    )
    expect(badServingsRes.status).toBe(400)
    expect(await badServingsRes.json()).toMatchObject({ code: 'VALIDATION_ERROR' })

    // Missing required food name on POST /api/foods
    const missingNameRes = await postFood(
      new Request('http://localhost/api/foods', {
        method: 'POST',
        body: JSON.stringify({ name: '', serving_size: '100g' }),
      }),
    )
    expect(missingNameRes.status).toBe(400)
    expect(await missingNameRes.json()).toMatchObject({ code: 'VALIDATION_ERROR' })
  })

  it('returns 403 FORBIDDEN for RLS denial and device-token calls to session-only routes', async () => {
    // Device token calling /api/auth/pairing/claim -> 403 FORBIDDEN (not 401!)
    mockResolveUser.mockResolvedValue({
      userId: 'user-1',
      authMethod: 'device-token',
      supabase: { from: vi.fn() },
    })

    const claimRes = await claimPairing(
      new Request('http://localhost/api/auth/pairing/claim', {
        method: 'POST',
        body: JSON.stringify({ code: 'ABCDEF' }),
      }),
    )
    expect(claimRes.status).toBe(403)
    expect(await claimRes.json()).toMatchObject({ code: 'FORBIDDEN' })

    // Postgres 42501 RLS denial on DELETE /api/log/[id] -> 403 FORBIDDEN without raw SQL
    mockResolveUser.mockResolvedValue({
      userId: 'user-1',
      authMethod: 'device-token',
      supabase: {
        from: vi.fn(() =>
          createChain({
            error: {
              code: '42501',
              message: 'permission denied for table daily_log via policy daily_log_delete',
            },
          }),
        ),
      },
    })

    const rlsRes = await deleteLogEntry(
      new Request('http://localhost/api/log/entry-1', { method: 'DELETE' }),
      { params: Promise.resolve({ id: 'entry-1' }) },
    )
    expect(rlsRes.status).toBe(403)
    const rlsJson = await rlsRes.json()
    expect(rlsJson.code).toBe('FORBIDDEN')
    expect(rlsJson.error).not.toContain('daily_log')
    expect(rlsJson.error).not.toContain('policy')
  })

  it('returns 404 NOT_FOUND when log entry does not exist', async () => {
    mockResolveUser.mockResolvedValue({
      userId: 'user-1',
      authMethod: 'device-token',
      supabase: {
        from: vi.fn(() => createChain({ data: null, error: null })),
      },
    })

    const res = await patchLogEntry(
      new Request('http://localhost/api/log/missing-id', {
        method: 'PATCH',
        body: JSON.stringify({ meal_type: 'dinner' }),
      }),
      { params: Promise.resolve({ id: 'missing-id' }) },
    )
    expect(res.status).toBe(404)
    expect(await res.json()).toMatchObject({ code: 'NOT_FOUND' })
  })

  it('returns 409 CONFLICT on duplicate unique constraint violation without leaking constraint name', async () => {
    mockResolveUser.mockResolvedValue({
      userId: 'user-1',
      authMethod: 'device-token',
      supabase: {
        from: vi.fn(() =>
          createChain({
            data: null,
            error: {
              code: '23505',
              message: 'duplicate key value violates unique constraint "foods_barcode_key"',
            },
          }),
        ),
      },
    })

    const res = await postFood(
      new Request('http://localhost/api/foods', {
        method: 'POST',
        body: JSON.stringify({ name: 'Protein Bar', serving_size: '1 bar', barcode: '0123456' }),
      }),
    )
    expect(res.status).toBe(409)
    const json = await res.json()
    expect(json.code).toBe('CONFLICT')
    expect(json.error).not.toContain('foods_barcode_key')
  })

  it('returns 500/503 (never 401) on database outages and unexpected exceptions without leaking DB internals', async () => {
    const consoleSpy = vi.spyOn(console, 'error').mockImplementation(() => {})
    try {
      // DB outage inside PATCH /api/log/[id]
      mockResolveUser.mockResolvedValue({
        userId: 'user-1',
        authMethod: 'device-token',
        supabase: {
          from: vi.fn(() =>
            createChain({
              data: null,
              error: {
                code: '08006',
                message: 'FATAL: terminating connection to postgres://internal:5432/fitness',
              },
            }),
          ),
        },
      })

      const dbDownRes = await patchLogEntry(
        new Request('http://localhost/api/log/entry-1', {
          method: 'PATCH',
          body: JSON.stringify({ meal_type: 'lunch' }),
        }),
        { params: Promise.resolve({ id: 'entry-1' }) },
      )
      expect(dbDownRes.status).toBe(503)
      const dbDownJson = await dbDownRes.json()
      expect(dbDownJson.code).toBe('SERVICE_UNAVAILABLE')
      expect(dbDownJson.error).not.toContain('postgres')
      expect(dbDownJson.error).not.toContain('FATAL')

      // ServiceError from resolveUser on /api/auth/validate returns 503, never 401
      mockResolveUser.mockRejectedValue(
        new ServiceError('The service is temporarily unavailable. Please try again.', 503),
      )
      const validateOutageRes = await validateAuth(
        new Request('http://localhost/api/auth/validate', {
          headers: { Authorization: 'Bearer valid-token' },
        }),
      )
      expect(validateOutageRes.status).toBe(503)
      expect(await validateOutageRes.json()).toMatchObject({ code: 'SERVICE_UNAVAILABLE' })
    } finally {
      consoleSpy.mockRestore()
    }
  })

  it('returns structured 401 codes for confirmed expired/revoked sessions and sanitizes login errors', async () => {
    mockResolveUser.mockRejectedValue(new AuthError('DEVICE_REVOKED'))
    const revokedRes = await validateAuth(
      new Request('http://localhost/api/auth/validate', {
        headers: { Authorization: 'Bearer revoked' },
      }),
    )
    expect(revokedRes.status).toBe(401)
    expect(await revokedRes.json()).toMatchObject({ code: 'DEVICE_REVOKED' })

    mockResolveUser.mockRejectedValue(new AuthError('SESSION_EXPIRED'))
    const expiredRes = await validateAuth(new Request('http://localhost/api/auth/validate'))
    expect(expiredRes.status).toBe(401)
    expect(await expiredRes.json()).toMatchObject({ code: 'SESSION_EXPIRED' })

    mockCreateClient.mockResolvedValue({
      auth: {
        signInWithPassword: vi.fn().mockResolvedValue({
          error: { status: 400, message: 'Invalid login credentials (gotrue internal detail)' },
        }),
      },
    })
    const loginRes = await postLogin(
      new Request('http://localhost/api/auth/login', {
        method: 'POST',
        body: JSON.stringify({ email: 'a@b.com', password: 'wrong' }),
      }),
    )
    expect(loginRes.status).toBe(401)
    const loginJson = await loginRes.json()
    expect(loginJson.code).toBe('INVALID_CREDENTIALS')
    expect(loginJson.error).not.toContain('gotrue')
  })
})
