import { createClient } from '@/lib/supabase/server'
import { createAdminClient } from '@/lib/supabase/admin'
import { createUserClient } from '@/lib/supabase/user-client'
import { AuthError, ServiceError } from '@/lib/api/errors'
import type { AuthResult } from './types'

interface SupabaseAuthErrorLike {
  name?: string
  code?: string
  status?: number
  message?: string
}

const SESSION_MISSING_NAMES = new Set(['AuthSessionMissingError'])
const SESSION_EXPIRED_CODES = new Set([
  'session_expired',
  'session_not_found',
  'bad_jwt',
  'invalid_jwt',
  'refresh_token_not_found',
  'refresh_token_already_used',
  'user_not_found',
  'user_banned',
])

const RETRYABLE_AUTH_NAMES = new Set(['AuthRetryableFetchError', 'AuthUnknownError'])

function classifySessionAuthError(
  err: unknown,
): 'missing' | 'expired' | 'service' {
  if (!err || typeof err !== 'object') return 'service'
  const authErr = err as SupabaseAuthErrorLike
  const name = authErr.name ?? ''
  const code = authErr.code ?? ''
  const status = typeof authErr.status === 'number' ? authErr.status : null
  const message = typeof authErr.message === 'string' ? authErr.message : ''

  if (SESSION_MISSING_NAMES.has(name) || /auth session missing/i.test(message)) {
    return 'missing'
  }

  if (
    RETRYABLE_AUTH_NAMES.has(name) ||
    (status !== null && (status === 0 || status >= 500)) ||
    /api.?key|fetch failed|econnrefused|etimedout|network|timeout|temporarily unavailable/i.test(
      message,
    )
  ) {
    return 'service'
  }

  if (SESSION_EXPIRED_CODES.has(code)) {
    return 'expired'
  }

  // Only treat an explicit 401 JWT/session error as expired; unrelated 403s
  // (e.g. proxy/WAF/misconfiguration) are classified as service failures.
  if (status === 401 && /jwt|token.*expired|invalid.*token|session/i.test(message)) {
    return 'expired'
  }

  return 'service'
}

async function createUserClientOrThrow(userId: string) {
  try {
    return await createUserClient(userId)
  } catch (err) {
    throw new ServiceError(
      'The service is temporarily unavailable. Please try again.',
      503,
      'SERVICE_UNAVAILABLE',
      { cause: err },
    )
  }
}

interface DeviceTokenRow {
  user_id: string
  revoked: boolean | null
  expires_at: string | null
}

function isValidDeviceTokenRow(row: unknown): row is DeviceTokenRow {
  if (typeof row !== 'object' || row === null) return false
  const candidate = row as Record<string, unknown>
  return (
    typeof candidate.user_id === 'string' &&
    candidate.user_id.length > 0 &&
    (candidate.revoked === null ||
      candidate.revoked === undefined ||
      typeof candidate.revoked === 'boolean') &&
    (candidate.expires_at === null ||
      candidate.expires_at === undefined ||
      typeof candidate.expires_at === 'string')
  )
}

export async function resolveDeviceToken(token: string): Promise<AuthResult> {
  const trimmed = token.trim()
  if (!trimmed) {
    throw new AuthError('AUTH_REQUIRED')
  }

  let rows: unknown
  let admin: ReturnType<typeof createAdminClient>

  try {
    admin = createAdminClient()
    // Use an array query with exact count instead of .maybeSingle() so both:
    // 1) empty upstream 404/204 responses (status 204, data null), and
    // 2) upstream 404 responses with a JSON array body (which postgrest-js
    //    rewrites to { data: [], error: null, status: 200, count: null })
    // are rejected as 503 SERVICE_UNAVAILABLE rather than confirmed revocation.
    const result = await admin
      .from('device_tokens')
      .select('user_id, revoked, expires_at', { count: 'exact' })
      .eq('token', trimmed)
      .limit(1)

    if (result.error) {
      throw new ServiceError(
        'The service is temporarily unavailable. Please try again.',
        503,
        'SERVICE_UNAVAILABLE',
        { cause: result.error },
      )
    }

    if (typeof result.status === 'number' && result.status !== 200) {
      throw new ServiceError(
        'The service is temporarily unavailable. Please try again.',
        503,
        'SERVICE_UNAVAILABLE',
        { cause: new Error(`Unexpected device token lookup status: ${result.status}`) },
      )
    }

    if (!Array.isArray(result.data) || typeof result.count !== 'number') {
      throw new ServiceError(
        'The service is temporarily unavailable. Please try again.',
        503,
        'SERVICE_UNAVAILABLE',
        { cause: new Error('Malformed or unverified device token lookup response') },
      )
    }

    rows = result.data
  } catch (err) {
    if (err instanceof ServiceError || err instanceof AuthError) throw err
    throw new ServiceError(
      'The service is temporarily unavailable. Please try again.',
      503,
      'SERVICE_UNAVAILABLE',
      { cause: err },
    )
  }

  const rowList = rows as unknown[]
  if (rowList.length === 0) {
    throw new AuthError('DEVICE_REVOKED')
  }

  const deviceToken = rowList[0]
  if (!isValidDeviceTokenRow(deviceToken)) {
    throw new ServiceError(
      'The service is temporarily unavailable. Please try again.',
      503,
      'SERVICE_UNAVAILABLE',
      { cause: new Error('Invalid device token row shape') },
    )
  }

  if (deviceToken.revoked) {
    throw new AuthError('DEVICE_REVOKED')
  }

  if (deviceToken.expires_at) {
    const expiresMs = new Date(deviceToken.expires_at).getTime()
    if (!Number.isFinite(expiresMs)) {
      throw new ServiceError(
        'The service is temporarily unavailable. Please try again.',
        503,
        'SERVICE_UNAVAILABLE',
        { cause: new Error('Invalid device token expires_at value') },
      )
    }
    if (expiresMs <= Date.now()) {
      throw new AuthError('SESSION_EXPIRED')
    }
  }

  // Non-fatal telemetry update — never fail the request or trigger re-link
  try {
    await admin
      .from('device_tokens')
      .update({ last_active_at: new Date().toISOString() })
      .eq('token', trimmed)
  } catch (err) {
    console.error('[resolveUser] Failed to update last_active_at', err)
  }

  const userClient = await createUserClientOrThrow(deviceToken.user_id)
  return { userId: deviceToken.user_id, authMethod: 'device-token', supabase: userClient }
}

export interface ResolveUserOptions {
  /**
   * When true and an Authorization: Bearer header is supplied, validate the
   * device token directly instead of letting a web session cookie mask a
   * revoked/expired device token.
   */
  preferDeviceToken?: boolean
}

export async function resolveUser(
  request: Request,
  options: ResolveUserOptions = {},
): Promise<AuthResult> {
  const authHeader = request.headers.get('authorization')
  const hasBearerHeader = Boolean(authHeader?.startsWith('Bearer '))

  if (options.preferDeviceToken && hasBearerHeader) {
    return resolveDeviceToken(authHeader!.slice(7))
  }

  // 1. Try session auth via cookies
  let sessionFailure: 'none' | 'missing' | 'expired' | 'service' = 'none'
  let sessionCause: unknown = undefined

  try {
    const supabase = await createClient()
    const {
      data: { user },
      error: sessionError,
    } = await supabase.auth.getUser()

    if (user) {
      const userClient = await createUserClientOrThrow(user.id)
      return { userId: user.id, authMethod: 'session', supabase: userClient }
    }

    if (sessionError) {
      sessionFailure = classifySessionAuthError(sessionError)
      sessionCause = sessionError
    }
  } catch (err) {
    if (err instanceof ServiceError || err instanceof AuthError) throw err
    sessionFailure = 'service'
    sessionCause = err
  }

  // 2. Fallback: device token from Authorization header
  if (!hasBearerHeader) {
    if (sessionFailure === 'service') {
      throw new ServiceError(
        'Authentication service is temporarily unavailable. Please try again.',
        503,
        'SERVICE_UNAVAILABLE',
        { cause: sessionCause },
      )
    }
    if (sessionFailure === 'expired') {
      throw new AuthError('SESSION_EXPIRED', undefined, { cause: sessionCause })
    }
    throw new AuthError('AUTH_REQUIRED')
  }

  return resolveDeviceToken(authHeader!.slice(7))
}
