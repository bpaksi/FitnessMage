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
    /fetch failed|econnrefused|etimedout|network|timeout|temporarily unavailable/i.test(message)
  ) {
    return 'service'
  }

  if (
    SESSION_EXPIRED_CODES.has(code) ||
    status === 401 ||
    status === 403 ||
    /jwt|token.*expired|invalid.*token|session/i.test(message)
  ) {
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

export async function resolveUser(request: Request): Promise<AuthResult> {
  const authHeader = request.headers.get('authorization')
  const hasBearerHeader = Boolean(authHeader?.startsWith('Bearer '))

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

  const token = authHeader!.slice(7).trim()
  if (!token) {
    throw new AuthError('AUTH_REQUIRED')
  }

  let deviceToken: {
    user_id: string
    revoked: boolean | null
    expires_at: string | null
  } | null = null

  let admin: ReturnType<typeof createAdminClient>
  try {
    admin = createAdminClient()
    const { data, error: dbError } = await admin
      .from('device_tokens')
      .select('user_id, revoked, expires_at')
      .eq('token', token)
      .maybeSingle()

    if (dbError) {
      throw new ServiceError(
        'The service is temporarily unavailable. Please try again.',
        503,
        'SERVICE_UNAVAILABLE',
        { cause: dbError },
      )
    }

    deviceToken = data
  } catch (err) {
    if (err instanceof ServiceError || err instanceof AuthError) throw err
    throw new ServiceError(
      'The service is temporarily unavailable. Please try again.',
      503,
      'SERVICE_UNAVAILABLE',
      { cause: err },
    )
  }

  if (!deviceToken || deviceToken.revoked) {
    throw new AuthError('DEVICE_REVOKED')
  }

  if (deviceToken.expires_at && new Date(deviceToken.expires_at).getTime() <= Date.now()) {
    throw new AuthError('SESSION_EXPIRED')
  }

  // Non-fatal telemetry update — never fail the request or trigger re-link
  try {
    await admin
      .from('device_tokens')
      .update({ last_active_at: new Date().toISOString() })
      .eq('token', token)
  } catch (err) {
    console.error('[resolveUser] Failed to update last_active_at', err)
  }

  const userClient = await createUserClientOrThrow(deviceToken.user_id)
  return { userId: deviceToken.user_id, authMethod: 'device-token', supabase: userClient }
}
