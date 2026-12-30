import { resolveUser } from '@/lib/auth/resolve-user'
import { mapPostgrestError } from '@/lib/api/errors'
import { handleApiError, ok } from '@/lib/api/response'

export async function GET(request: Request) {
  try {
    const { userId, supabase } = await resolveUser(request)

    // Clean up expired pending tokens (never accepted, past expiry)
    await supabase
      .from('device_tokens')
      .delete()
      .eq('user_id', userId)
      .is('last_active_at', null)
      .lt('expires_at', new Date().toISOString())

    // Return only accepted devices (last_active_at is set on first verify)
    const { data, error: dbError } = await supabase
      .from('device_tokens')
      .select('id, device_name, device_type, created_at, last_active_at, revoked')
      .eq('user_id', userId)
      .not('last_active_at', 'is', null)
      .order('created_at', { ascending: false })

    if (dbError) {
      throw mapPostgrestError(dbError, {
        fallbackMessage: 'Unable to load linked devices right now.',
      })
    }
    return ok(data)
  } catch (err) {
    return handleApiError(err)
  }
}
