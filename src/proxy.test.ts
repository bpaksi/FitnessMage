import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'
import { NextRequest } from 'next/server'

interface CookieMethods {
  setAll: (cookies: { name: string; value: string; options: object }[]) => void
}

vi.mock('@supabase/ssr', () => ({
  createServerClient: (_url: string, _key: string, { cookies }: { cookies: CookieMethods }) => ({
    auth: {
      // An expired access token: getUser refreshes it and writes the new cookie
      getUser: async () => {
        cookies.setAll([{ name: 'sb-session', value: 'refreshed', options: { path: '/' } }])
        return { data: { user: { id: 'user-1' } } }
      },
    },
  }),
}))

import { proxy } from './proxy'

const request = (path: string) =>
  new NextRequest(`http://localhost${path}`, { headers: { cookie: 'sb-session=stale' } })

describe('proxy session refresh', () => {
  beforeEach(() => {
    vi.stubEnv('SUPABASE_URL', 'http://supabase.test')
    vi.stubEnv('SUPABASE_PUBLISHABLE_KEY', 'publishable')
  })
  afterEach(() => vi.unstubAllEnvs())

  it('gives the refreshed cookie to both the browser and this request', async () => {
    const response = await proxy(request('/settings'))
    expect(response.cookies.get('sb-session')?.value).toBe('refreshed')
    expect(response.headers.get('x-middleware-request-cookie')).toContain('sb-session=refreshed')
  })

  it('keeps the refreshed cookie on the root redirect', async () => {
    const response = await proxy(request('/'))
    expect(response.headers.get('location')).toBe('http://localhost/settings')
    expect(response.cookies.get('sb-session')?.value).toBe('refreshed')
  })
})
