import { isAuthLossErrorCode, type ApiErrorCode } from '@/lib/api/errors'
import { IDEMPOTENCY_KEY_HEADER } from '@/lib/api/idempotency-header'
import { getDeviceToken, clearDeviceToken } from './token-store'
import { getBrowserTimeZone, TIMEZONE_HEADER } from '@/lib/utils/calendar-date'

export type ApiClientErrorKind =
  | 'auth'
  | 'validation'
  | 'permission'
  | 'not_found'
  | 'conflict'
  | 'rate_limit'
  | 'server'
  | 'network'
  | 'unknown'

export interface ApiClientErrorOptions {
  message: string
  status: number | null
  code: string
  kind: ApiClientErrorKind
  retryable: boolean
  isAuthLoss?: boolean
  cause?: unknown
}

export class ApiClientError extends Error {
  readonly status: number | null
  readonly code: string
  readonly kind: ApiClientErrorKind
  readonly retryable: boolean
  readonly isAuthLoss: boolean

  constructor(options: ApiClientErrorOptions) {
    super(options.message, options.cause !== undefined ? { cause: options.cause } : undefined)
    this.name = 'ApiClientError'
    this.status = options.status
    this.code = options.code
    this.kind = options.kind
    this.retryable = options.retryable
    this.isAuthLoss = options.isAuthLoss ?? false
  }
}

interface ApiClientOptions {
  /** Sees a successful response, for headers the body does not carry. */
  onResponse?: (response: Response) => void
  method?: string
  body?: unknown
  headers?: Record<string, string>
  idempotencyKey?: string
}

interface ParsedErrorPayload {
  error?: unknown
  code?: unknown
}

const CLIENT_SAFE_ERROR_CODES = new Set<string>([
  'AUTH_REQUIRED',
  'SESSION_EXPIRED',
  'DEVICE_REVOKED',
  'INVALID_CREDENTIALS',
  'VALIDATION_ERROR',
  'FORBIDDEN',
  'NOT_FOUND',
  'CONFLICT',
  'RATE_LIMITED',
])

const UNSAFE_INTERNAL_PATTERN =
  /<!doctype|<html|postgres|pgrst\d*|sqlstate|relation\s+"|violates\s+(?:row-level|foreign|unique|check|not-null)|permission\s+denied\s+for\s+(?:table|relation|schema|sequence|function)|column\s+["']?[a-z0-9_]+["']?\s+does\s+not\s+exist|syntax\s+error\s+at\s+or\s+near|duplicate\s+key\s+value|null\s+value\s+in\s+column|supabase|gotrue|jwt|bearer\s+|econnrefused|enotfound|stack\s*trace/i

let authRedirectInFlight = false
let customNavigator: ((path: string) => void) | null = null

export function createIdempotencyKey(): string {
  if (typeof crypto !== 'undefined' && typeof crypto.randomUUID === 'function') {
    return crypto.randomUUID()
  }
  return `op-${Date.now()}-${Math.random().toString(36).slice(2, 12)}`
}

export function resetAuthRedirectGuard(): void {
  authRedirectInFlight = false
}

export function setApiClientNavigator(fn: ((path: string) => void) | null): void {
  customNavigator = fn
}

function navigateTo(path: string): void {
  if (customNavigator) {
    customNavigator(path)
    return
  }
  if (typeof window !== 'undefined') {
    window.location.assign(path)
  }
}

export function isConfirmedAuthLoss(status: number, body: unknown): boolean {
  if (status !== 401) return false
  if (typeof body !== 'object' || body === null) return false
  return isAuthLossErrorCode((body as ParsedErrorPayload).code)
}

export function isAuthLossError(err: unknown): boolean {
  return err instanceof ApiClientError && err.isAuthLoss
}

export function shouldRetrySwrError(err: unknown): boolean {
  if (err instanceof ApiClientError) {
    if (err.isAuthLoss) return false
    return err.retryable
  }
  return true
}

export function getUserErrorMessage(
  err: unknown,
  fallback = 'Something went wrong. Please try again.',
): string {
  if (err instanceof ApiClientError && err.message) {
    return err.message
  }
  return fallback
}

function defaultMessageForStatus(status: number, confirmedAuthLoss: boolean): string {
  if (status === 401) {
    return confirmedAuthLoss
      ? 'Your session has expired. Please link your device again.'
      : 'Unable to verify your request right now. Please try again.'
  }

  switch (status) {
    case 400:
      return 'Please check your input and try again.'
    case 403:
      return 'You do not have permission to perform this action.'
    case 404:
      return 'The requested item was not found.'
    case 409:
      return 'This action conflicts with existing data.'
    case 429:
      return 'Too many requests. Please wait a moment and try again.'
    case 502:
    case 503:
    case 504:
      return 'The service is temporarily unavailable. Please try again.'
    default:
      return status >= 500
        ? 'Something went wrong on the server. Please try again.'
        : 'Unable to complete the request. Please try again.'
  }
}

function kindForStatus(status: number, confirmedAuthLoss: boolean): ApiClientErrorKind {
  if (confirmedAuthLoss) return 'auth'
  switch (status) {
    case 400:
      return 'validation'
    case 403:
      return 'permission'
    case 404:
      return 'not_found'
    case 409:
      return 'conflict'
    case 429:
      return 'rate_limit'
    default:
      return status >= 500 ? 'server' : 'unknown'
  }
}

function sanitizeServerMessage(
  status: number,
  payload: ParsedErrorPayload | null,
  confirmedAuthLoss: boolean,
): string {
  // Never surface arbitrary server text for 5xx responses or unconfirmed 401s.
  // A food provider outage is the exception: the route wrote that message.
  const providerOutage = status === 503 && payload?.code === 'PROVIDER_UNAVAILABLE'
  if (providerOutage && typeof payload?.error === 'string' && payload.error.trim()) {
    return payload.error.trim()
  }
  if (status >= 500) {
    return defaultMessageForStatus(status, false)
  }

  const code = typeof payload?.code === 'string' ? payload.code : ''
  const rawMessage = typeof payload?.error === 'string' ? payload.error.trim() : ''

  if (status === 401 && !confirmedAuthLoss && code !== 'INVALID_CREDENTIALS') {
    return defaultMessageForStatus(401, false)
  }

  if (
    !rawMessage ||
    !CLIENT_SAFE_ERROR_CODES.has(code) ||
    UNSAFE_INTERNAL_PATTERN.test(rawMessage)
  ) {
    return defaultMessageForStatus(status, confirmedAuthLoss)
  }

  return rawMessage
}

function isStaleAuthResponse(requestToken: string | null): boolean {
  const currentToken = getDeviceToken()
  return currentToken !== null && currentToken !== requestToken
}

function initiateReLinkOnce(requestToken: string | null): void {
  if (isStaleAuthResponse(requestToken)) return
  if (authRedirectInFlight) return
  authRedirectInFlight = true
  // Only clear if the stored token still matches the token this request sent
  if (requestToken === null || getDeviceToken() === requestToken) {
    clearDeviceToken()
  }
  if (typeof window !== 'undefined' && window.location.pathname !== '/link') {
    navigateTo('/link')
  }
}

export async function validateStoredDeviceToken(
  token: string,
): Promise<'valid' | 'revoked' | 'transient_error'> {
  try {
    const res = await fetch('/api/auth/validate', {
      headers: { Authorization: `Bearer ${token}` },
    })

    if (res.ok) {
      resetAuthRedirectGuard()
      return 'valid'
    }

    const payload = (await res.json().catch(() => null)) as ParsedErrorPayload | null
    if (isConfirmedAuthLoss(res.status, payload)) {
      // Never erase a newer token that replaced `token` while validation was in flight
      if (getDeviceToken() === token) {
        clearDeviceToken()
      }
      return 'revoked'
    }

    // Server / DB / non-auth error — leave the stored device token intact
    return 'transient_error'
  } catch {
    // Disconnected / network error — leave the stored device token intact
    return 'transient_error'
  }
}

export async function apiClient<T>(url: string, options: ApiClientOptions = {}): Promise<T> {
  const requestToken = getDeviceToken()
  const timeZone = getBrowserTimeZone()
  const { method = 'GET', body, headers = {}, idempotencyKey, onResponse } = options

  let res: Response
  try {
    res = await fetch(url, {
      method,
      headers: {
        'Content-Type': 'application/json',
        ...(timeZone ? { [TIMEZONE_HEADER]: timeZone } : {}),
        ...(requestToken ? { Authorization: `Bearer ${requestToken}` } : {}),
        ...(idempotencyKey ? { [IDEMPOTENCY_KEY_HEADER]: idempotencyKey } : {}),
        ...headers,
      },
      ...(body !== undefined ? { body: JSON.stringify(body) } : {}),
    })
  } catch (err) {
    throw new ApiClientError({
      message: 'Unable to connect. Check your internet connection and try again.',
      status: null,
      code: 'NETWORK_ERROR',
      kind: 'network',
      retryable: true,
      isAuthLoss: false,
      cause: err,
    })
  }

  if (!res.ok) {
    const payload = (await res.json().catch(() => null)) as ParsedErrorPayload | null
    const confirmedAuthLoss = isConfirmedAuthLoss(res.status, payload)

    if (confirmedAuthLoss) {
      // Ignore delayed 401s from an older or pre-pairing request when a newer
      // token is already active so we never erase a newly paired session.
      if (isStaleAuthResponse(requestToken)) {
        throw new ApiClientError({
          message: 'Your session updated. Please try again.',
          status: 401,
          code: 'STALE_AUTH_RESPONSE',
          kind: 'unknown',
          retryable: true,
          isAuthLoss: false,
        })
      }

      initiateReLinkOnce(requestToken)
      const authCode = (payload?.code as ApiErrorCode) ?? 'AUTH_REQUIRED'
      throw new ApiClientError({
        message: sanitizeServerMessage(res.status, payload, true),
        status: 401,
        code: authCode,
        kind: 'auth',
        retryable: false,
        isAuthLoss: true,
      })
    }

    const kind = kindForStatus(res.status, false)
    const code =
      typeof payload?.code === 'string' && payload.code.trim()
        ? payload.code.trim()
        : res.status >= 500
          ? 'SERVICE_UNAVAILABLE'
          : 'REQUEST_FAILED'

    throw new ApiClientError({
      message: sanitizeServerMessage(res.status, payload, false),
      status: res.status,
      code,
      kind,
      retryable: res.status === 429 || res.status >= 500,
      isAuthLoss: false,
    })
  }

  onResponse?.(res)

  try {
    return (await res.json()) as T
  } catch (err) {
    throw new ApiClientError({
      message: 'Unexpected response from the server. Please try again.',
      status: res.status,
      code: 'INVALID_RESPONSE',
      kind: 'server',
      retryable: true,
      isAuthLoss: false,
      cause: err,
    })
  }
}
