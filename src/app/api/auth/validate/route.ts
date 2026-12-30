import { resolveUser } from '@/lib/auth/resolve-user'
import { handleApiError, ok } from '@/lib/api/response'

export async function GET(request: Request) {
  try {
    // When a Bearer device token is provided, validate that credential directly
    // so an unrelated web session cookie cannot mask a revoked device token.
    await resolveUser(request, { preferDeviceToken: true })
    return ok({ valid: true })
  } catch (err) {
    return handleApiError(err)
  }
}
