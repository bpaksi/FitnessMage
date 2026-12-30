import { createHash } from 'node:crypto'
import { NextResponse } from 'next/server'
import { ConflictError } from './errors'
import { IDEMPOTENCY_KEY_HEADER } from './idempotency-header'

export { IDEMPOTENCY_KEY_HEADER }

const IDEMPOTENCY_TTL_MS = 15 * 60 * 1000
const MAX_CACHE_ENTRIES = 2000
const VALID_KEY_PATTERN = /^[a-zA-Z0-9._-]{8,128}$/

interface CachedResult {
  status: number
  data: unknown
  payloadHash: string
  expiresAt: number
}

interface InFlightEntry {
  payloadHash: string
  promise: Promise<{ status: number; data: unknown }>
}

// Note: In-memory per server instance (matching src/lib/api/rate-limit.ts).
// Durable multi-instance idempotency storage is tracked as a follow-up.
const completedStore = new Map<string, CachedResult>()
const inFlightStore = new Map<string, InFlightEntry>()

function canonicalize(value: unknown): unknown {
  if (Array.isArray(value)) {
    return value.map(canonicalize)
  }
  if (value !== null && typeof value === 'object') {
    const sorted: Record<string, unknown> = {}
    for (const key of Object.keys(value as Record<string, unknown>).sort()) {
      const v = (value as Record<string, unknown>)[key]
      if (v !== undefined) {
        sorted[key] = canonicalize(v)
      }
    }
    return sorted
  }
  return value
}

function hashPayload(payload: unknown): string {
  return createHash('sha256')
    .update(JSON.stringify(canonicalize(payload)) ?? 'null')
    .digest('hex')
}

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
 * user-scoped `Idempotency-Key` header and identical canonical payload.
 * Reusing a key with a different payload throws 409 Conflict instead of
 * silently returning a prior response. Only 2xx outcomes are cached.
 */
export async function withIdempotency<T>(
  request: Request,
  userId: string,
  scope: string,
  payload: unknown,
  execute: () => Promise<{ data: T; status?: number }>,
): Promise<NextResponse> {
  const key = extractIdempotencyKey(request)
  if (!key) {
    const { data, status = 200 } = await execute()
    return NextResponse.json(data, { status })
  }

  const cacheKey = `${userId}:${scope}:${key}`
  const payloadHash = hashPayload(payload)
  const now = Date.now()

  const cached = completedStore.get(cacheKey)
  if (cached && cached.expiresAt > now) {
    if (cached.payloadHash !== payloadHash) {
      throw new ConflictError(
        'This request key was already used with different details. Please submit again.',
      )
    }
    return NextResponse.json(cached.data, { status: cached.status })
  }

  const existingInFlight = inFlightStore.get(cacheKey)
  if (existingInFlight) {
    if (existingInFlight.payloadHash !== payloadHash) {
      throw new ConflictError(
        'This request key is already in use with different details. Please submit again.',
      )
    }
    const result = await existingInFlight.promise
    return NextResponse.json(result.data, { status: result.status })
  }

  const promise = (async () => {
    const { data, status = 200 } = await execute()
    if (status >= 200 && status < 300) {
      pruneExpired(Date.now())
      completedStore.set(cacheKey, {
        status,
        data,
        payloadHash,
        expiresAt: Date.now() + IDEMPOTENCY_TTL_MS,
      })
    }
    return { status, data }
  })()

  inFlightStore.set(cacheKey, { payloadHash, promise })
  try {
    const result = await promise
    return NextResponse.json(result.data, { status: result.status })
  } finally {
    inFlightStore.delete(cacheKey)
  }
}
