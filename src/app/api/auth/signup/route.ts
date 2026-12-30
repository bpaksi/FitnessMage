import { createClient } from '@/lib/supabase/server'
import {
  ConflictError,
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
    const { error: authError } = await supabase.auth.signUp({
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
        throw new RateLimitError('Too many signup attempts. Please wait a moment and try again.', {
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

      if (
        code === 'user_already_exists' ||
        /already registered|already exists/i.test(authError.message ?? '')
      ) {
        throw new ConflictError('An account with this email already exists.', {
          cause: authError,
        })
      }

      if (code === 'weak_password') {
        throw new ValidationError('Password must be at least 6 characters.', {
          cause: authError,
        })
      }

      if (code === 'validation_failed' || code === 'email_address_invalid' || status === 400 || status === 422) {
        throw new ValidationError(
          'Unable to create account. Please check your details and try again.',
          { cause: authError },
        )
      }

      throw new ServiceError(
        'Unable to create account right now. Please try again.',
        503,
        'SERVICE_UNAVAILABLE',
        { cause: authError },
      )
    }

    return ok({ success: true })
  } catch (err) {
    return handleApiError(err, 'Unable to create account right now. Please try again.')
  }
}
