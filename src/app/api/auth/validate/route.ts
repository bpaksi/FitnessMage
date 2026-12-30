import { resolveUser } from '@/lib/auth/resolve-user'
import { handleApiError, ok } from '@/lib/api/response'

export async function GET(request: Request) {
  try {
    await resolveUser(request)
    return ok({ valid: true })
  } catch (err) {
    return handleApiError(err)
  }
}
