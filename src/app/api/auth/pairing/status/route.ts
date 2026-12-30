import { createAdminClient } from '@/lib/supabase/admin'
import { AuthError, RateLimitError, mapPostgrestError } from '@/lib/api/errors'
import { handleApiError, ok } from '@/lib/api/response'
import { pairingStatusLimiter } from '@/lib/api/rate-limit'

export async function GET(request: Request) {
  try {
    const authHeader = request.headers.get('authorization')
    if (!authHeader?.startsWith('Bearer ')) {
      throw new AuthError('AUTH_REQUIRED', 'Missing pairing token.')
    }

    const token = authHeader.slice(7).trim()
    if (!token) {
      throw new AuthError('AUTH_REQUIRED', 'Missing pairing token.')
    }

    const rateResult = await pairingStatusLimiter(token)
    if (!rateResult.success) {
      throw new RateLimitError('Too many requests. Please wait a moment and try again.')
    }

    const admin = createAdminClient()
    const { data, error: dbError } = await admin
      .from('pairing_codes')
      .select('claimed_by, expires_at')
      .eq('token', token)
      .maybeSingle()

    if (dbError) {
      throw mapPostgrestError(dbError, {
        fallbackMessage: 'Unable to check pairing status right now.',
      })
    }

    if (!data) {
      return ok({ status: 'expired' })
    }

    if (new Date(data.expires_at) < new Date() && !data.claimed_by) {
      return ok({ status: 'expired' })
    }

    if (data.claimed_by) {
      // Clean up — pairing code served its purpose
      await admin.from('pairing_codes').delete().eq('token', token)
      return ok({ status: 'linked' })
    }

    return ok({ status: 'pending' })
  } catch (err) {
    return handleApiError(err)
  }
}
