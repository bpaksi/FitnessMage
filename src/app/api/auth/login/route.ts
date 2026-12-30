import { createClient } from '@/lib/supabase/server'
import { AuthError, ServiceError, ValidationError, parseJsonObject } from '@/lib/api/errors'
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
      if (
        authError.name === 'AuthRetryableFetchError' ||
        (status !== null && (status === 0 || status >= 500))
      ) {
        throw new ServiceError(
          'Authentication service is temporarily unavailable. Please try again.',
          503,
          'SERVICE_UNAVAILABLE',
          { cause: authError },
        )
      }
      throw new AuthError('INVALID_CREDENTIALS', 'Invalid email or password.', {
        cause: authError,
      })
    }

    return ok({ success: true })
  } catch (err) {
    return handleApiError(err, 'Unable to sign in right now. Please try again.')
  }
}
