import { resolveUser } from '@/lib/auth/resolve-user'
import { createAdminClient } from '@/lib/supabase/admin'
import {
  ForbiddenError,
  NotFoundError,
  RateLimitError,
  ValidationError,
  mapPostgrestError,
  parseJsonObject,
} from '@/lib/api/errors'
import { handleApiError, ok } from '@/lib/api/response'
import { pairingClaimLimiter } from '@/lib/api/rate-limit'

export async function POST(request: Request) {
  try {
    const auth = await resolveUser(request)
    if (auth.authMethod !== 'session') {
      throw new ForbiddenError('Web session authentication is required to link a device.')
    }
    const userId = auth.userId

    const rateResult = await pairingClaimLimiter(userId)
    if (!rateResult.success) {
      throw new RateLimitError('Too many attempts. Please wait a moment and try again.')
    }

    const body = await parseJsonObject(request)
    const code = body.code
    if (!code || typeof code !== 'string') {
      throw new ValidationError('Code is required.')
    }

    const normalized = code.toUpperCase().replace(/[^ABCDEFGHJKMNPQRSTUVWXYZ23456789]/g, '')
    if (normalized.length !== 6) {
      throw new ValidationError('Invalid code format.')
    }

    const admin = createAdminClient()
    const { data: pairingCode, error: lookupError } = await admin
      .from('pairing_codes')
      .select('id, token, device_name, device_type, device_info')
      .eq('code', normalized)
      .is('claimed_by', null)
      .gt('expires_at', new Date().toISOString())
      .maybeSingle()

    if (lookupError) {
      throw mapPostgrestError(lookupError, {
        fallbackMessage: 'Unable to verify pairing code right now. Please try again.',
      })
    }

    if (!pairingCode) {
      throw new NotFoundError('Invalid or expired code.')
    }

    // Create permanent device_tokens entry
    const { error: insertError } = await admin
      .from('device_tokens')
      .insert({
        user_id: userId,
        token: pairingCode.token,
        device_name: pairingCode.device_name,
        device_type: pairingCode.device_type,
        device_info: pairingCode.device_info,
        last_active_at: new Date().toISOString(),
        expires_at: null,
      })

    if (insertError) {
      throw mapPostgrestError(insertError, {
        conflictMessage: 'This device is already linked.',
        fallbackMessage: 'Unable to link device right now. Please try again.',
      })
    }

    // Mark pairing code as claimed
    const { error: claimError } = await admin
      .from('pairing_codes')
      .update({ claimed_by: userId })
      .eq('id', pairingCode.id)

    if (claimError) {
      console.error('[pairing/claim] Failed to mark pairing code claimed', claimError)
    }

    return ok({ linked: true, device_name: pairingCode.device_name })
  } catch (err) {
    return handleApiError(err)
  }
}
