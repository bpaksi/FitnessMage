/**
 * Server-only settings. All are read when used, not at import, so the build
 * needs none of them. The error names the variable and never includes a value.
 */
type ServerEnvName =
  | 'SUPABASE_URL'
  | 'SUPABASE_PUBLISHABLE_KEY'
  | 'SUPABASE_SERVICE_ROLE_KEY'
  | 'SUPABASE_JWT_SECRET'

export function requireEnv(name: ServerEnvName): string {
  const value = process.env[name]
  if (!value?.trim()) throw new Error(`Missing required environment variable: ${name}`)
  return value
}
