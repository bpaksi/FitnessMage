import { randomBytes } from 'crypto'
import { createAdminClient } from '@/lib/supabase/admin'
import { generatePairingCode } from '@/lib/auth/pairing-code'
import { RateLimitError, mapPostgrestError } from '@/lib/api/errors'
import { handleApiError, ok } from '@/lib/api/response'
import { pairingRequestLimiter } from '@/lib/api/rate-limit'

export async function POST(request: Request) {
  try {
    const ip = request.headers.get('x-forwarded-for') || 'unknown'
    const rateResult = await pairingRequestLimiter(ip)
    if (!rateResult.success) {
      throw new RateLimitError('Too many requests. Please wait a moment and try again.')
    }

    let device_name = 'Mobile Device'
    let device_type = 'unknown'
    let device_info = {}

    try {
      const body = await request.json()
      if (body && typeof body === 'object' && !Array.isArray(body)) {
        if (typeof body.device_name === 'string') device_name = body.device_name.slice(0, 100)
        if (
          typeof body.device_type === 'string' &&
          ['phone', 'tablet', 'unknown'].includes(body.device_type)
        ) {
          device_type = body.device_type
        }
        if (
          body.device_info &&
          typeof body.device_info === 'object' &&
          !Array.isArray(body.device_info)
        ) {
          device_info = body.device_info
        }
      }
    } catch {
      // Optional body — fall back to defaults
    }

    const admin = createAdminClient()

    // Clean up expired codes (best effort)
    await admin
      .from('pairing_codes')
      .delete()
      .lt('expires_at', new Date().toISOString())

    const code = generatePairingCode()
    const token = randomBytes(32).toString('hex')
    const expires_at = new Date(Date.now() + 5 * 60 * 1000).toISOString()

    const { error: dbError } = await admin
      .from('pairing_codes')
      .insert({ code, token, device_name, device_type, device_info, expires_at })

    if (dbError) {
      throw mapPostgrestError(dbError, {
        fallbackMessage: 'Unable to generate pairing code right now. Please try again.',
      })
    }

    return ok({ code, token }, 201)
  } catch (err) {
    return handleApiError(err, 'Unable to generate pairing code right now. Please try again.')
  }
}
