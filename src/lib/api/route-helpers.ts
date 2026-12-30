import type { z } from 'zod'
import { resolveUser } from '@/lib/auth/resolve-user'
import { handleApiError } from '@/lib/api/response'
import { ValidationError, parseJsonObject } from '@/lib/api/errors'
import { validationMessage } from '@/lib/foods/schema'
import type { AuthResult } from '@/lib/auth/types'

/**
 * Run a handler for a signed-in user. Typed errors keep their status and code;
 * anything else is a sanitized 500. Only `resolveUser` produces a 401, which is
 * what unlinks a mobile device.
 */
export async function withUser(
  request: Request,
  handler: (auth: AuthResult) => Promise<Response>,
  fallbackMessage?: string,
): Promise<Response> {
  try {
    return await handler(await resolveUser(request))
  } catch (err) {
    return handleApiError(err, fallbackMessage)
  }
}

/** Parse and validate a JSON object body; throws a 400 ValidationError. */
export async function parseBody<T>(request: Request, schema: z.ZodType<T>): Promise<T> {
  const parsed = schema.safeParse(await parseJsonObject(request))
  if (!parsed.success) throw new ValidationError(validationMessage(parsed.error))
  return parsed.data
}
