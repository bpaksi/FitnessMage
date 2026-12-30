import { describe, expect, it, vi } from 'vitest'
import { createFakeSupabase } from '@/test/fake-supabase'

const mocks = vi.hoisted(() => ({ resolveUser: vi.fn() }))
vi.mock('@/lib/auth/resolve-user', () => ({ resolveUser: mocks.resolveUser }))

import { DELETE } from './route'

describe('DELETE /api/devices/[id]', () => {
  it.each([
    ['a removed device', { id: 'device-1' }, 200],
    ['nothing removed', null, 404],
  ])('answers %s', async (_label, data, status) => {
    const fake = createFakeSupabase([{ data }])
    mocks.resolveUser.mockResolvedValue({ userId: 'user-1', supabase: fake.client })

    const res = await DELETE(new Request('http://localhost/x', { method: 'DELETE' }), {
      params: Promise.resolve({ id: 'device-1' }),
    })

    expect(res.status).toBe(status)
  })
})
