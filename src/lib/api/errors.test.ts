import { describe, expect, it, vi } from 'vitest'
import {
  AuthError,
  ConflictError,
  ForbiddenError,
  NotFoundError,
  RateLimitError,
  ServiceError,
  ValidationError,
  mapPostgrestError,
  parseJsonObject,
} from './errors'
import { handleApiError } from './response'

describe('API typed errors and PostgREST error mapping', () => {
  it('maps PostgREST/Postgres codes to structured AppErrors without leaking raw DB details', () => {
    const rawDetail = 'relation "daily_log" violates constraint "daily_log_pkey" (user_id=abc)'

    const notFound = mapPostgrestError({
      code: 'PGRST116',
      details: 'The result contains 0 rows',
      message: 'JSON object requested, multiple (or no) rows returned',
    })
    expect(notFound).toBeInstanceOf(NotFoundError)
    expect(notFound.status).toBe(404)
    expect(notFound.code).toBe('NOT_FOUND')
    expect(notFound.userMessage).not.toContain('daily_log')
    expect(notFound.userMessage).not.toContain('PGRST116')

    // Multi-row PGRST116 (2, 10, 11, 100 rows) is a 500 DATABASE_ERROR, never 404 NotFoundError
    for (const count of [2, 10, 11, 100]) {
      const multiRow = mapPostgrestError({
        code: 'PGRST116',
        details: `The result contains ${count} rows`,
        message: 'JSON object requested, multiple (or no) rows returned',
      })
      expect(multiRow).toBeInstanceOf(ServiceError)
      expect(multiRow.status).toBe(500)
      expect(multiRow.code).toBe('DATABASE_ERROR')
      expect(multiRow.userMessage).not.toContain('rows')
    }

    const forbidden = mapPostgrestError({
      code: '42501',
      message: 'new row violates row-level security policy for table "foods"',
    })
    expect(forbidden).toBeInstanceOf(ForbiddenError)
    expect(forbidden.status).toBe(403)
    expect(forbidden.code).toBe('FORBIDDEN')
    expect(forbidden.userMessage).not.toContain('row-level security')
    expect(forbidden.userMessage).not.toContain('foods')

    const conflict = mapPostgrestError({
      code: '23505',
      message: 'duplicate key value violates unique constraint "foods_barcode_key"',
    })
    expect(conflict).toBeInstanceOf(ConflictError)
    expect(conflict.status).toBe(409)
    expect(conflict.code).toBe('CONFLICT')
    expect(conflict.userMessage).not.toContain('foods_barcode_key')

    for (const pgCode of ['22P02', '23502', '23503', '23514']) {
      const validation = mapPostgrestError({
        code: pgCode,
        message: `invalid input syntax for type uuid: "${rawDetail}"`,
      })
      expect(validation).toBeInstanceOf(ValidationError)
      expect(validation.status).toBe(400)
      expect(validation.code).toBe('VALIDATION_ERROR')
      expect(validation.userMessage).not.toContain('uuid')
      expect(validation.userMessage).not.toContain('daily_log')
    }

    // Backend JWT mismatch with PostgREST must be a 503 service error, never a 401
    const jwtServerIssue = mapPostgrestError({
      code: 'PGRST301',
      message: 'JWT expired or invalid signature',
    })
    expect(jwtServerIssue).toBeInstanceOf(ServiceError)
    expect(jwtServerIssue.status).toBe(503)
    expect(jwtServerIssue.code).toBe('SERVICE_UNAVAILABLE')
    expect(jwtServerIssue.userMessage).not.toContain('JWT')

    // Connection / outage errors map to 503
    const outage = mapPostgrestError({
      code: '08006',
      message: 'connection failure: ECONNREFUSED 127.0.0.1:54361',
    })
    expect(outage).toBeInstanceOf(ServiceError)
    expect(outage.status).toBe(503)
    expect(outage.code).toBe('SERVICE_UNAVAILABLE')
    expect(outage.userMessage).not.toContain('54361')
    expect(outage.userMessage).not.toContain('ECONNREFUSED')

    // Unknown DB error maps to 500 DATABASE_ERROR with sanitized message
    const unknownDb = mapPostgrestError({
      code: 'XX000',
      message: 'internal postgres heap corruption on page 42',
    })
    expect(unknownDb).toBeInstanceOf(ServiceError)
    expect(unknownDb.status).toBe(500)
    expect(unknownDb.code).toBe('DATABASE_ERROR')
    expect(unknownDb.userMessage).not.toContain('postgres')
    expect(unknownDb.userMessage).not.toContain('heap')
  })

  it('parses JSON objects and throws 400 ValidationError on invalid JSON or non-objects', async () => {
    const validReq = new Request('http://localhost/api/test', {
      method: 'POST',
      body: JSON.stringify({ ok: true }),
    })
    expect(await parseJsonObject(validReq)).toEqual({ ok: true })

    const badJsonReq = new Request('http://localhost/api/test', {
      method: 'POST',
      body: '{not-valid-json',
    })
    await expect(parseJsonObject(badJsonReq)).rejects.toMatchObject({
      status: 400,
      code: 'VALIDATION_ERROR',
    })

    const arrayReq = new Request('http://localhost/api/test', {
      method: 'POST',
      body: JSON.stringify([1, 2, 3]),
    })
    await expect(parseJsonObject(arrayReq)).rejects.toMatchObject({
      status: 400,
      code: 'VALIDATION_ERROR',
    })
  })

  it('formats all AppError subclasses and unexpected runtime errors in handleApiError', async () => {
    const consoleSpy = vi.spyOn(console, 'error').mockImplementation(() => {})

    try {
      const cases = [
        { err: new ValidationError('Bad field.'), status: 400, code: 'VALIDATION_ERROR' },
        { err: new AuthError('SESSION_EXPIRED'), status: 401, code: 'SESSION_EXPIRED' },
        { err: new AuthError('DEVICE_REVOKED'), status: 401, code: 'DEVICE_REVOKED' },
        { err: new ForbiddenError(), status: 403, code: 'FORBIDDEN' },
        { err: new NotFoundError(), status: 404, code: 'NOT_FOUND' },
        { err: new ConflictError(), status: 409, code: 'CONFLICT' },
        { err: new RateLimitError(), status: 429, code: 'RATE_LIMITED' },
        { err: new ServiceError(), status: 503, code: 'SERVICE_UNAVAILABLE' },
      ]

      for (const c of cases) {
        const res = handleApiError(c.err)
        expect(res.status).toBe(c.status)
        const json = await res.json()
        expect(json.code).toBe(c.code)
        expect(typeof json.error).toBe('string')
        expect(json.error.length).toBeGreaterThan(0)
      }

      const syntaxRes = handleApiError(new SyntaxError('Unexpected token } in JSON'))
      expect(syntaxRes.status).toBe(400)
      expect(await syntaxRes.json()).toEqual({
        error: 'Invalid JSON request body.',
        code: 'VALIDATION_ERROR',
      })

      const unexpectedRes = handleApiError(
        new Error('SUPABASE_SERVICE_ROLE_KEY invalid for postgres://secret@host'),
      )
      expect(unexpectedRes.status).toBe(500)
      const unexpectedJson = await unexpectedRes.json()
      expect(unexpectedJson.code).toBe('INTERNAL_ERROR')
      expect(unexpectedJson.error).not.toContain('SUPABASE')
      expect(unexpectedJson.error).not.toContain('postgres')
      expect(unexpectedJson.error).not.toContain('secret')
    } finally {
      consoleSpy.mockRestore()
    }
  })
})
