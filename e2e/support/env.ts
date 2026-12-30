import { execFileSync } from 'node:child_process'

export const PORT = 3100
export const BASE_URL = `http://localhost:${PORT}`

interface SupabaseEnv {
  url: string
  anonKey: string
  serviceRoleKey: string
  jwtSecret: string
}

let cached: SupabaseEnv | undefined

/** Reads the running local Supabase stack. Refuses anything that is not loopback. */
export function supabaseEnv(): SupabaseEnv {
  if (cached) return cached

  let output: string
  try {
    output = execFileSync('pnpm', ['exec', 'supabase', 'status', '-o', 'env'], {
      encoding: 'utf8',
      stdio: ['ignore', 'pipe', 'ignore'],
    })
  } catch {
    throw new Error('Local Supabase is not running. Start it with `pnpm db:start`.')
  }

  const values = Object.fromEntries(
    [...output.matchAll(/^([A-Z_]+)="?(.*?)"?$/gm)].map((m) => [m[1], m[2]]),
  )
  const { API_URL, ANON_KEY, SERVICE_ROLE_KEY, JWT_SECRET } = values
  if (!API_URL || !ANON_KEY || !SERVICE_ROLE_KEY || !JWT_SECRET) {
    throw new Error('`supabase status -o env` did not return the expected variables.')
  }

  const host = new URL(API_URL).hostname
  if (host !== '127.0.0.1' && host !== 'localhost') {
    throw new Error('End-to-end tests only run against a local Supabase.')
  }

  cached = { url: API_URL, anonKey: ANON_KEY, serviceRoleKey: SERVICE_ROLE_KEY, jwtSecret: JWT_SECRET }
  return cached
}

/** Environment for the app under test. Process env wins over any .env.local. */
export function appEnv(): Record<string, string> {
  const supabase = supabaseEnv()
  return {
    SUPABASE_URL: supabase.url,
    SUPABASE_PUBLISHABLE_KEY: supabase.anonKey,
    SUPABASE_SERVICE_ROLE_KEY: supabase.serviceRoleKey,
    SUPABASE_JWT_SECRET: supabase.jwtSecret,
    // Any value enables the USDA code path; the request is answered by the stub.
    USDA_API_KEY: 'e2e-stub-key',
    NEXT_TELEMETRY_DISABLED: '1',
  }
}
