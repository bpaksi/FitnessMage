import { createHash } from 'node:crypto'
import { SignJWT, jwtVerify } from 'jose'
import { catalogFoodSchema, type CatalogFood } from './schema'

/**
 * External foods are previewed first and saved only when logged. The preview is
 * signed so that what reaches the shared catalog is what the server fetched from
 * the provider, not whatever the client sends back.
 */

const AUDIENCE = 'food-preview'

function signingKey(): Uint8Array {
  const secret = process.env.SUPABASE_SERVICE_ROLE_KEY
  if (!secret) throw new Error('SUPABASE_SERVICE_ROLE_KEY is not set')
  // Domain-separated so this key is never interchangeable with the Supabase one.
  return createHash('sha256').update(`${AUDIENCE}:${secret}`).digest()
}

export function signFoodPreview(food: CatalogFood): Promise<string> {
  return new SignJWT({ food })
    .setProtectedHeader({ alg: 'HS256' })
    .setAudience(AUDIENCE)
    .setIssuedAt()
    .setExpirationTime('24h')
    .sign(signingKey())
}

/** The signed food, or null when the token is forged, altered or expired. */
export async function verifyFoodPreview(token: string): Promise<CatalogFood | null> {
  try {
    const { payload } = await jwtVerify(token, signingKey(), {
      audience: AUDIENCE,
      algorithms: ['HS256'],
    })
    const parsed = catalogFoodSchema.safeParse(payload.food)
    return parsed.success ? parsed.data : null
  } catch {
    return null
  }
}

/** Client-facing preview: no id until saved, plus the proof needed to save it. */
export async function toFoodPreview(food: CatalogFood) {
  const now = new Date().toISOString()
  return {
    ...food,
    id: '',
    user_id: null,
    created_at: now,
    updated_at: now,
    catalog_token: await signFoodPreview(food),
  }
}
