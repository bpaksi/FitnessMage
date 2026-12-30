import { describe, expect, it } from 'vitest'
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
})
