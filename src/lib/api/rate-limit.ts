// Fixed-window limits held in process memory, so each server instance counts
// separately and a restart resets them. That is enough here: they only damp
// bursts (external API quotas, pairing). Pairing tokens are 256-bit and codes
// expire in 5 minutes, so security does not rest on an exact shared count.
interface RateLimitOptions {
  maxRequests: number
  windowMs: number
}

interface RateLimitResult {
  success: boolean
  remaining: number
}

export function createRateLimiter(options: RateLimitOptions) {
  const { maxRequests, windowMs } = options
  // One store per limiter: several are keyed by user id and must not share counts.
  const store = new Map<string, { count: number; resetAt: number }>()

  let sweepAt = 0

  return async (identifier: string): Promise<RateLimitResult> => {
    const now = Date.now()
    // Drop expired windows once per window, so one-off keys do not pile up
    if (now >= sweepAt) {
      for (const [key, value] of store) if (now > value.resetAt) store.delete(key)
      sweepAt = now + windowMs
    }
    const entry = store.get(identifier)

    if (!entry || now > entry.resetAt) {
      store.set(identifier, { count: 1, resetAt: now + windowMs })
      return { success: true, remaining: maxRequests - 1 }
    }

    if (entry.count >= maxRequests) {
      return { success: false, remaining: 0 }
    }

    entry.count++
    return { success: true, remaining: maxRequests - entry.count }
  }
}

export const barcodeLimiter = createRateLimiter({
  maxRequests: 30,
  windowMs: 60_000,
})

export const pairingRequestLimiter = createRateLimiter({
  maxRequests: 3,
  windowMs: 60_000,
})

export const pairingStatusLimiter = createRateLimiter({
  maxRequests: 60,
  windowMs: 60_000,
})

export const pairingClaimLimiter = createRateLimiter({
  maxRequests: 5,
  windowMs: 60_000,
})

export const usdaSearchLimiter = createRateLimiter({
  maxRequests: 15,
  windowMs: 60_000,
})
