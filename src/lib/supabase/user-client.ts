import { createClient } from '@supabase/supabase-js'
import { SignJWT } from 'jose'
import { Database } from '@/lib/supabase'
import { requireEnv } from '@/lib/env'

/**
 * The paired-device bridge: a phone has no Supabase session, so after its device
 * token is checked we sign a short-lived JWT for its owner, and RLS applies as
 * it does on the web. Web requests use their own session instead.
 */
export async function createUserClient(userId: string) {
  const jwtSecret = new TextEncoder().encode(requireEnv('SUPABASE_JWT_SECRET'))
  const jwt = await new SignJWT({
    sub: userId,
    role: 'authenticated',
    iss: 'supabase',
    aud: 'authenticated',
  })
    .setProtectedHeader({ alg: 'HS256', typ: 'JWT' })
    .setIssuedAt()
    .setExpirationTime('5m')
    .sign(jwtSecret)

  return createClient<Database>(
    requireEnv('SUPABASE_URL'),
    requireEnv('SUPABASE_PUBLISHABLE_KEY'),
    {
      global: { headers: { Authorization: `Bearer ${jwt}` } },
      auth: {
        autoRefreshToken: false,
        persistSession: false,
      },
    },
  )
}
