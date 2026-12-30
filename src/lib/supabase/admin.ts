import { createClient } from '@supabase/supabase-js'
import { Database } from '@/lib/supabase'
import { requireEnv } from '@/lib/env'

export function createAdminClient() {
  return createClient<Database>(
    requireEnv('SUPABASE_URL'),
    requireEnv('SUPABASE_SERVICE_ROLE_KEY'),
    {
      auth: {
        autoRefreshToken: false,
        persistSession: false,
      },
    },
  )
}
