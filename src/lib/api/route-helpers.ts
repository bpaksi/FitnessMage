import type { z } from 'zod'
import { resolveUser } from '@/lib/auth/resolve-user'
import { error, unauthorized } from '@/lib/api/response'
import { validationMessage } from '@/lib/foods/schema'
import type { AuthResult } from '@/lib/auth/types'

/**
 * Run a handler for a signed-in user. Only an auth failure answers 401 (which
 * unlinks a mobile device); anything the handler throws is a generic 500.
 */
export async function withUser(
  request: Request,
  handler: (auth: AuthResult) => Promise<Response>,
): Promise<Response> {
  let auth: AuthResult
  try {
    auth = await resolveUser(request)
  } catch {
    return unauthorized()
  }

  try {
    return await handler(auth)
  } catch (e) {
    console.error(e)
    return error('Something went wrong', 500)
  }
}

/** Parse and validate a JSON body, or produce the 400 to return. */
export async function parseBody<T>(
  request: Request,
  schema: z.ZodType<T>,
): Promise<{ ok: true; data: T } | { ok: false; response: Response }> {
  let body: unknown
  try {
    body = await request.json()
  } catch {
    return { ok: false, response: error('Invalid JSON body') }
  }

  const parsed = schema.safeParse(body)
  if (!parsed.success) return { ok: false, response: error(validationMessage(parsed.error)) }
  return { ok: true, data: parsed.data }
}
