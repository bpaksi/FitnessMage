import { NextResponse } from 'next/server'

export const IDEMPOTENCY_KEY_HEADER = 'idempotency-key'

const IDEMPOTENCY_TTL_MS = 15 * 60 * 1000
const MAX_CACHE_ENTRIES = 2000
const VALID_KEY_PATTERN = /^[a-zA-Z0-9._-]{8,128}$/

interface CachedResult {
  status: number
  data: unknown
  expiresAt: number
}

const completedStore = new Map<string, CachedResult>()
const inFlightStore = new Map<string, Promise<{ status: number; data: unknown }>>()

function pruneExpired(now: number): void {
  for (const [k, v] of completedStore) {
    if (v.expiresAt <= now) {
      completedStore.delete(k)
    }
  }
  while (completedStore.size > MAX_CACHE_ENTRIES) {
    const oldest = completedStore.keys().next().value
    if (oldest === undefined) break
    completedStore.delete(oldest)
  }
}

export function clearIdempotencyStore(): void {
  completedStore.clear()
  inFlightStore.clear()
}

export function extractIdempotencyKey(request: Request): string | null {
  const raw = request.headers.get(IDEMPOTENCY_KEY_HEADER)?.trim()
  if (!raw || !VALID_KEY_PATTERN.test(raw)) return null
  return raw
}

/**
 * Deduplicates retried or concurrent POST writes sharing the same
 * user-scoped `Idempotency-Key` header. Only 2xx outcomes are cached;
 * failures remain retryable with the same key.
 */
export async function withIdempotency<T>(
  request: Request,
  userId: string,
  scope: string,
  execute: () => Promise<{ data: T; status?: number }>,
): Promise<NextResponse> {
  const key = extractIdempotencyKey(request)
  if (!key) {
    const { data, status = 200 } = await execute()
    return NextResponse.json(data, { status })
  }

  const cacheKey = `${userId}:${scope}:${key}`
  const now = Date.now()
  const cached = completedStore.get(cacheKey)
  if (cached && cached.expiresAt > now) {
    return NextResponse.json(cached.data, { status: cached.status })
  }

  const existingInFlight = inFlightStore.get(cacheKey)
  if (existingInFlight) {
    const result = await existingInFlight
    return NextResponse.json(result.data, { status: result.status })
  }

  const promise = (async () => {
    const { data, status = 200 } = await execute()
    if (status >= 200 && status < 300) {
      pruneExpired(Date.now())
      completedStore.set(cacheKey, {
        status,
        data,
        expiresAt: Date.now() + IDEMPOTENCY_TTL_MS,
      })
    }
    return { status, data }
  })()

  inFlightStore.set(cacheKey, promise)
  try {
    const result = await promise
    return NextResponse.json(result.data, { status: result.status })
  } finally {
    inFlightStore.delete(cacheKey)
  }
}
