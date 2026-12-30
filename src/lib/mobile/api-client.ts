import { isAuthLossErrorCode, type ApiErrorCode } from '@/lib/api/errors'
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
  method?: string
  body?: unknown
  headers?: Record<string, string>
}

interface ParsedErrorPayload {
  error?: unknown
  code?: unknown
}

const KNOWN_API_CODES = new Set<string>([
  'AUTH_REQUIRED',
  'SESSION_EXPIRED',
  'DEVICE_REVOKED',
  'INVALID_CREDENTIALS',
  'VALIDATION_ERROR',
  'FORBIDDEN',
  'NOT_FOUND',
  'CONFLICT',
  'RATE_LIMITED',
  'DATABASE_ERROR',
  'SERVICE_UNAVAILABLE',
  'INTERNAL_ERROR',
])

const UNSAFE_INTERNAL_PATTERN =
  /<!doctype|<html|postgres|pgrst\d*|sqlstate|relation\s+"|violates\s+(?:row-level|foreign|unique|check|not-null)|supabase|jwt|bearer\s+/i

let authRedirectInFlight = false
let customNavigator: ((path: string) => void) | null = null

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

function defaultMessageForStatus(status: number): string {
  switch (status) {
    case 400:
      return 'Please check your input and try again.'
    case 401:
      return 'Your session has expired. Please link your device again.'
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

function sanitizeServerMessage(status: number, payload: ParsedErrorPayload | null): string {
  const rawMessage = typeof payload?.error === 'string' ? payload.error.trim() : ''
  const hasKnownCode = typeof payload?.code === 'string' && KNOWN_API_CODES.has(payload.code)

  if (!rawMessage || UNSAFE_INTERNAL_PATTERN.test(rawMessage)) {
    return defaultMessageForStatus(status)
  }

  if (status >= 500 && !hasKnownCode) {
    return defaultMessageForStatus(status)
  }

  return rawMessage
}

function initiateReLinkOnce(): void {
  if (authRedirectInFlight) return
  authRedirectInFlight = true
  clearDeviceToken()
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
      clearDeviceToken()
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
  const token = getDeviceToken()
  const timeZone = getBrowserTimeZone()
  const { method = 'GET', body, headers = {} } = options

  let res: Response
  try {
    res = await fetch(url, {
      method,
      headers: {
        'Content-Type': 'application/json',
        ...(timeZone ? { [TIMEZONE_HEADER]: timeZone } : {}),
        ...(token ? { Authorization: `Bearer ${token}` } : {}),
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
      initiateReLinkOnce()
      const authCode = (payload?.code as ApiErrorCode) ?? 'AUTH_REQUIRED'
      throw new ApiClientError({
        message: sanitizeServerMessage(res.status, payload),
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
      message: sanitizeServerMessage(res.status, payload),
      status: res.status,
      code,
      kind,
      retryable: res.status === 429 || res.status >= 500,
      isAuthLoss: false,
    })
  }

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
