import { describe, expect, it, vi } from 'vitest'
import { createRateLimiter } from './rate-limit'

describe('createRateLimiter', () => {
  it('limits each key, and limiters do not share counts', async () => {
    const a = createRateLimiter({ maxRequests: 1, windowMs: 60_000 })
    const b = createRateLimiter({ maxRequests: 1, windowMs: 60_000 })

    expect((await a('user-1')).success).toBe(true)
    expect((await a('user-1')).success).toBe(false)
    expect((await a('user-2')).success).toBe(true)
    expect((await b('user-1')).success).toBe(true)
  })

  it('starts a fresh window after expiry, including after a sweep', async () => {
    vi.useFakeTimers()
    try {
      const limit = createRateLimiter({ maxRequests: 1, windowMs: 1_000 })
      await limit('a')
      vi.advanceTimersByTime(500)
      await limit('b')
      vi.advanceTimersByTime(700)

      expect((await limit('a')).success).toBe(true)
      expect((await limit('b')).success).toBe(false)
    } finally {
      vi.useRealTimers()
    }
  })
})
