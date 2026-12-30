import { beforeEach, describe, expect, it, vi } from 'vitest'
import { AuthError, ServiceError } from '@/lib/api/errors'
import { clearIdempotencyStore, IDEMPOTENCY_KEY_HEADER } from '@/lib/api/idempotency'

const mockResolveUser = vi.fn()
const mockCreateClient = vi.fn()
const mockCreateAdminClient = vi.fn()

vi.mock('@/lib/auth/resolve-user', () => ({
  resolveUser: (...args: unknown[]) => mockResolveUser(...args),
}))

vi.mock('@/lib/supabase/server', () => ({
  createClient: (...args: unknown[]) => mockCreateClient(...args),
}))

vi.mock('@/lib/supabase/admin', () => ({
  createAdminClient: (...args: unknown[]) => mockCreateAdminClient(...args),
}))

vi.mock('@/lib/api/rate-limit', () => ({
  pairingClaimLimiter: vi.fn().mockResolvedValue({ success: true }),
  usdaSearchLimiter: vi.fn().mockResolvedValue({ success: false }),
}))

import { POST as postLog } from '@/app/api/log/route'
import { POST as postWater } from '@/app/api/log/water/route'
import { POST as postCopy } from '@/app/api/log/copy/route'
import { PATCH as patchLogEntry, DELETE as deleteLogEntry } from '@/app/api/log/[id]/route'
import { POST as postFood } from '@/app/api/foods/route'
import { GET as searchFoods } from '@/app/api/foods/search/route'
import { GET as validateAuth } from '@/app/api/auth/validate/route'
import { POST as claimPairing } from '@/app/api/auth/pairing/claim/route'
import { POST as postLogin } from '@/app/api/auth/login/route'
import { POST as postSignup } from '@/app/api/auth/signup/route'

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

describe('API route error classification, validation, idempotency, and sanitization', () => {
  beforeEach(() => {
    vi.clearAllMocks()
    clearIdempotencyStore()
  })

  it('returns 400 VALIDATION_ERROR (never 401) for malformed JSON, invalid input, and non-string dates', async () => {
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

    // Non-string date on POST /api/log must be rejected (never silently default to today)
    const numericDateLogRes = await postLog(
      new Request('http://localhost/api/log', {
        method: 'POST',
        body: JSON.stringify({ food_id: 'food-1', date: 20260401 }),
      }),
    )
    expect(numericDateLogRes.status).toBe(400)
    expect(await numericDateLogRes.json()).toMatchObject({ code: 'VALIDATION_ERROR' })

    // Non-string date on POST /api/log/water must be rejected
    const numericDateWaterRes = await postWater(
      new Request('http://localhost/api/log/water', {
        method: 'POST',
        body: JSON.stringify({ date: 12345 }),
      }),
    )
    expect(numericDateWaterRes.status).toBe(400)
    expect(await numericDateWaterRes.json()).toMatchObject({ code: 'VALIDATION_ERROR' })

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

  it('deduplicates retried POST writes sharing an Idempotency-Key across /api/log, /api/log/water, /api/log/copy, and /api/foods', async () => {
    let insertCount = 0
    mockResolveUser.mockResolvedValue({
      userId: 'user-1',
      authMethod: 'device-token',
      supabase: {
        from: vi.fn((table: string) => {
          if (table === 'foods') {
            return {
              insert: vi.fn(() => {
                insertCount++
                return createChain({
                  data: { id: `food-${insertCount}`, name: 'Oats', serving_size: '1 cup' },
                  error: null,
                })
              }),
              select: vi.fn(() =>
                createChain({
                  data: [{ id: 'food-owned', user_id: 'user-1', name: 'Water', serving_size: '8 oz', source: 'manual', calories: 0, protein: 0, carbs: 0, fat: 0 }],
                  error: null,
                }),
              ),
            }
          }
          if (table === 'daily_log') {
            return {
              select: vi.fn(() =>
                createChain({
                  data: [
                    {
                      food_id: 'food-owned',
                      meal_id: null,
                      servings: 1,
                      meal_type: 'breakfast',
                      calories: 100,
                      protein: 10,
                      carbs: 10,
                      fat: 2,
                      food: { id: 'food-owned', user_id: 'user-1', name: 'Eggs', serving_size: '2 eggs', source: 'manual', calories: 100, protein: 10, carbs: 10, fat: 2 },
                    },
                  ],
                  error: null,
                }),
              ),
              insert: vi.fn(() => {
                insertCount++
                return createChain({
                  data: { id: `log-${insertCount}` },
                  error: null,
                })
              }),
            }
          }
          return createChain({ data: null, error: null })
        }),
      },
    })

    // 1. POST /api/foods retried with same Idempotency-Key -> single insert
    const opFood = '00000000-0000-4000-8000-000000000001'
    const f1 = await postFood(
      new Request('http://localhost/api/foods', {
        method: 'POST',
        headers: { [IDEMPOTENCY_KEY_HEADER]: opFood },
        body: JSON.stringify({ name: 'Oats', serving_size: '1 cup' }),
      }),
    )
    const f2 = await postFood(
      new Request('http://localhost/api/foods', {
        method: 'POST',
        headers: { [IDEMPOTENCY_KEY_HEADER]: opFood },
        body: JSON.stringify({ name: 'Oats', serving_size: '1 cup' }),
      }),
    )
    expect(f1.status).toBe(201)
    expect(f2.status).toBe(201)
    expect(await f1.json()).toEqual(await f2.json())
    expect(insertCount).toBe(1)

    // Reusing the same Idempotency-Key with a DIFFERENT payload -> 409 CONFLICT
    const fMismatch = await postFood(
      new Request('http://localhost/api/foods', {
        method: 'POST',
        headers: { [IDEMPOTENCY_KEY_HEADER]: opFood },
        body: JSON.stringify({ name: 'Granola', serving_size: '1 cup' }),
      }),
    )
    expect(fMismatch.status).toBe(409)
    expect(await fMismatch.json()).toMatchObject({ code: 'CONFLICT' })
    expect(insertCount).toBe(1)

    // 2. POST /api/log/water retried with same Idempotency-Key -> single insert; different meal/date -> 409
    const opWater = '00000000-0000-4000-8000-000000000002'
    const w1 = await postWater(
      new Request('http://localhost/api/log/water', {
        method: 'POST',
        headers: { [IDEMPOTENCY_KEY_HEADER]: opWater },
        body: JSON.stringify({ date: '2026-04-01', meal_type: 'breakfast' }),
      }),
    )
    const w2 = await postWater(
      new Request('http://localhost/api/log/water', {
        method: 'POST',
        headers: { [IDEMPOTENCY_KEY_HEADER]: opWater },
        body: JSON.stringify({ date: '2026-04-01', meal_type: 'breakfast' }),
      }),
    )
    expect(w1.status).toBe(201)
    expect(w2.status).toBe(201)
    expect(await w1.json()).toEqual(await w2.json())
    expect(insertCount).toBe(2)

    const wDifferentMeal = await postWater(
      new Request('http://localhost/api/log/water', {
        method: 'POST',
        headers: { [IDEMPOTENCY_KEY_HEADER]: opWater },
        body: JSON.stringify({ date: '2026-04-02', meal_type: 'lunch' }),
      }),
    )
    expect(wDifferentMeal.status).toBe(409)
    expect(await wDifferentMeal.json()).toMatchObject({ code: 'CONFLICT' })
    expect(insertCount).toBe(2)

    // 3. POST /api/log/copy retried with same Idempotency-Key -> single insert
    const opCopy = '00000000-0000-4000-8000-000000000003'
    const c1 = await postCopy(
      new Request('http://localhost/api/log/copy', {
        method: 'POST',
        headers: { [IDEMPOTENCY_KEY_HEADER]: opCopy },
        body: JSON.stringify({
          sourceDate: '2026-03-31',
          sourceMealType: 'breakfast',
          targetDate: '2026-04-01',
          targetMealType: 'breakfast',
        }),
      }),
    )
    const c2 = await postCopy(
      new Request('http://localhost/api/log/copy', {
        method: 'POST',
        headers: { [IDEMPOTENCY_KEY_HEADER]: opCopy },
        body: JSON.stringify({
          sourceDate: '2026-03-31',
          sourceMealType: 'breakfast',
          targetDate: '2026-04-01',
          targetMealType: 'breakfast',
        }),
      }),
    )
    expect(c1.status).toBe(201)
    expect(c2.status).toBe(201)
    expect(await c1.json()).toEqual(await c2.json())
    expect(insertCount).toBe(3)
  })

  it('returns 500/503 (never 401) on database outages without leaking DB internals', async () => {
    const consoleSpy = vi.spyOn(console, 'error').mockImplementation(() => {})
    try {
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

  it('classifies login/signup errors accurately (429, 403 email_not_confirmed, 503 AuthUnknownError, 401 only for invalid_credentials)', async () => {
    const consoleSpy = vi.spyOn(console, 'error').mockImplementation(() => {})
    try {
      // Rate limit -> 429 (not 401)
      mockCreateClient.mockResolvedValue({
        auth: {
          signInWithPassword: vi.fn().mockResolvedValue({
            error: { status: 429, code: 'over_request_rate_limit', message: 'rate limit' },
          }),
          signUp: vi.fn().mockResolvedValue({
            error: { status: 429, code: 'over_request_rate_limit', message: 'rate limit' },
          }),
        },
      })
      const login429 = await postLogin(
        new Request('http://localhost/api/auth/login', {
          method: 'POST',
          body: JSON.stringify({ email: 'a@b.com', password: 'pw' }),
        }),
      )
      expect(login429.status).toBe(429)
      expect(await login429.json()).toMatchObject({ code: 'RATE_LIMITED' })

      const signup429 = await postSignup(
        new Request('http://localhost/api/auth/signup', {
          method: 'POST',
          body: JSON.stringify({ email: 'a@b.com', password: 'password123' }),
        }),
      )
      expect(signup429.status).toBe(429)
      expect(await signup429.json()).toMatchObject({ code: 'RATE_LIMITED' })

      // email_not_confirmed -> 403 FORBIDDEN (not 401)
      mockCreateClient.mockResolvedValue({
        auth: {
          signInWithPassword: vi.fn().mockResolvedValue({
            error: { status: 400, code: 'email_not_confirmed', message: 'Email not confirmed' },
          }),
        },
      })
      const unconfirmedRes = await postLogin(
        new Request('http://localhost/api/auth/login', {
          method: 'POST',
          body: JSON.stringify({ email: 'a@b.com', password: 'pw' }),
        }),
      )
      expect(unconfirmedRes.status).toBe(403)
      expect(await unconfirmedRes.json()).toMatchObject({ code: 'FORBIDDEN' })

      // AuthUnknownError -> 503 SERVICE_UNAVAILABLE (not 401)
      mockCreateClient.mockResolvedValue({
        auth: {
          signInWithPassword: vi.fn().mockResolvedValue({
            error: { name: 'AuthUnknownError', status: 400, message: 'Unexpected auth error' },
          }),
        },
      })
      const unknownRes = await postLogin(
        new Request('http://localhost/api/auth/login', {
          method: 'POST',
          body: JSON.stringify({ email: 'a@b.com', password: 'pw' }),
        }),
      )
      expect(unknownRes.status).toBe(503)
      expect(await unknownRes.json()).toMatchObject({ code: 'SERVICE_UNAVAILABLE' })

      // Explicit invalid_credentials -> 401 INVALID_CREDENTIALS (sanitized)
      mockCreateClient.mockResolvedValue({
        auth: {
          signInWithPassword: vi.fn().mockResolvedValue({
            error: {
              status: 400,
              code: 'invalid_credentials',
              message: 'Invalid login credentials (gotrue internal detail)',
            },
          }),
        },
      })
      const badCredsRes = await postLogin(
        new Request('http://localhost/api/auth/login', {
          method: 'POST',
          body: JSON.stringify({ email: 'a@b.com', password: 'wrong' }),
        }),
      )
      expect(badCredsRes.status).toBe(401)
      const badCredsJson = await badCredsRes.json()
      expect(badCredsJson.code).toBe('INVALID_CREDENTIALS')
      expect(badCredsJson.error).not.toContain('gotrue')
    } finally {
      consoleSpy.mockRestore()
    }
  })

  it('passes search text as a bound argument and maps DB outages to 503', async () => {
    const rpc = vi.fn().mockResolvedValue({
      data: [{ id: 'food-1', name: 'Chicken, breast', brand: null }],
      error: null,
    })
    mockResolveUser.mockResolvedValue({
      userId: 'user-1',
      authMethod: 'device-token',
      supabase: { rpc },
    })

    const res = await searchFoods(
      new Request('http://localhost/api/foods/search?q=Chicken,%20%22breast%22'),
    )
    expect(res.status).toBe(200)
    expect(rpc).toHaveBeenCalledWith('search_foods', { search_term: 'Chicken, "breast"' })

    // DB outage during search surfaces 503 SERVICE_UNAVAILABLE instead of 401 or fake empty results
    const consoleSpy = vi.spyOn(console, 'error').mockImplementation(() => {})
    try {
      rpc.mockResolvedValue({
        data: null,
        error: { code: '08006', message: 'connection failed to postgres' },
      })

      const errRes = await searchFoods(
        new Request('http://localhost/api/foods/search?q=chicken'),
      )
      expect(errRes.status).toBe(503)
      const errJson = await errRes.json()
      expect(errJson.code).toBe('SERVICE_UNAVAILABLE')
      expect(errJson.error).not.toContain('postgres')
    } finally {
      consoleSpy.mockRestore()
    }
  })

  it('passes preferDeviceToken: true in GET /api/auth/validate and returns structured 401 codes', async () => {
    mockResolveUser.mockRejectedValue(new AuthError('DEVICE_REVOKED'))
    const revokedRes = await validateAuth(
      new Request('http://localhost/api/auth/validate', {
        headers: { Authorization: 'Bearer revoked' },
      }),
    )
    expect(mockResolveUser).toHaveBeenCalledWith(expect.any(Request), {
      preferDeviceToken: true,
    })
    expect(revokedRes.status).toBe(401)
    expect(await revokedRes.json()).toMatchObject({ code: 'DEVICE_REVOKED' })
  })
})
