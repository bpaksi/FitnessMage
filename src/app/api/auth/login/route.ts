import { createClient } from '@/lib/supabase/server'
import {
  AuthError,
  ForbiddenError,
  RateLimitError,
  ServiceError,
  ValidationError,
  parseJsonObject,
} from '@/lib/api/errors'
import { handleApiError, ok } from '@/lib/api/response'

export async function POST(request: Request) {
  try {
    const body = await parseJsonObject(request)
    const email = typeof body.email === 'string' ? body.email.trim() : ''
    const password = typeof body.password === 'string' ? body.password : ''

    if (!email || !password) {
      throw new ValidationError('Email and password are required.')
    }

    const supabase = await createClient()
    const { error: authError } = await supabase.auth.signInWithPassword({
      email,
      password,
    })

    if (authError) {
      const status = typeof authError.status === 'number' ? authError.status : null
      const code = authError.code ?? ''

      if (
        status === 429 ||
        code === 'over_request_rate_limit' ||
        code === 'over_email_send_rate_limit'
      ) {
        throw new RateLimitError('Too many sign-in attempts. Please wait a moment and try again.', {
          cause: authError,
        })
      }

      if (
        authError.name === 'AuthRetryableFetchError' ||
        authError.name === 'AuthUnknownError' ||
        status === 0 ||
        (status !== null && status >= 500)
      ) {
        throw new ServiceError(
          'Authentication service is temporarily unavailable. Please try again.',
          503,
          'SERVICE_UNAVAILABLE',
          { cause: authError },
        )
      }

      if (code === 'email_not_confirmed') {
        throw new ForbiddenError('Please confirm your email address before signing in.', {
          cause: authError,
        })
      }

      if (code === 'user_banned') {
        throw new ForbiddenError('This account is currently disabled.', {
          cause: authError,
        })
      }

      if (
        code === 'invalid_credentials' ||
        /invalid login credentials/i.test(authError.message ?? '')
      ) {
        throw new AuthError('INVALID_CREDENTIALS', 'Invalid email or password.', {
          cause: authError,
        })
      }

      if (code === 'validation_failed' || status === 400 || status === 422) {
        throw new ValidationError('Please enter a valid email and password.', {
          cause: authError,
        })
      }

      throw new ServiceError(
        'Unable to sign in right now. Please try again.',
        503,
        'SERVICE_UNAVAILABLE',
        { cause: authError },
      )
    }

    return ok({ success: true })
  } catch (err) {
    return handleApiError(err, 'Unable to sign in right now. Please try again.')
  }
}
