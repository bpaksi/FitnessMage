import { afterEach, describe, expect, it, vi } from 'vitest'
import { requireEnv } from './env'
import { createUserClient } from './supabase/user-client'

describe('requireEnv', () => {
  afterEach(() => vi.unstubAllEnvs())

  it('returns a set value', () => {
    vi.stubEnv('SUPABASE_URL', 'http://supabase.test')
    expect(requireEnv('SUPABASE_URL')).toBe('http://supabase.test')
  })

  it.each(['', '   '])('names the missing variable for %j', (value) => {
    vi.stubEnv('SUPABASE_JWT_SECRET', value)
    expect(() => requireEnv('SUPABASE_JWT_SECRET')).toThrow(
      'Missing required environment variable: SUPABASE_JWT_SECRET',
    )
  })

  it('fails the device bridge by name rather than signing with an empty secret', async () => {
    vi.stubEnv('SUPABASE_JWT_SECRET', '')
    await expect(createUserClient('user-1')).rejects.toThrow(/SUPABASE_JWT_SECRET/)
  })
})
