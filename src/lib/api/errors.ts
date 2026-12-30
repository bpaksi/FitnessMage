export const AUTH_LOSS_ERROR_CODES = [
  'AUTH_REQUIRED',
  'SESSION_EXPIRED',
  'DEVICE_REVOKED',
] as const

export type AuthLossErrorCode = (typeof AUTH_LOSS_ERROR_CODES)[number]

export type AuthErrorCode = AuthLossErrorCode | 'INVALID_CREDENTIALS'

export type ApiErrorCode =
  | AuthErrorCode
  | 'VALIDATION_ERROR'
  | 'FORBIDDEN'
  | 'NOT_FOUND'
  | 'CONFLICT'
  | 'RATE_LIMITED'
  | 'DATABASE_ERROR'
  | 'SERVICE_UNAVAILABLE'
  // An external food database is down; its message is written for the user
  | 'PROVIDER_UNAVAILABLE'
  | 'INTERNAL_ERROR'

export interface ApiErrorBody {
  error: string
  code: ApiErrorCode
}

export function isAuthLossErrorCode(code: unknown): code is AuthLossErrorCode {
  return typeof code === 'string' && (AUTH_LOSS_ERROR_CODES as readonly string[]).includes(code)
}

export class AppError extends Error {
  readonly status: number
  readonly code: ApiErrorCode
  readonly userMessage: string

  constructor(
    userMessage: string,
    status: number,
    code: ApiErrorCode,
    options?: { cause?: unknown },
  ) {
    super(userMessage, options)
    this.name = new.target.name
    this.status = status
    this.code = code
    this.userMessage = userMessage
  }
}

export class AuthError extends AppError {
  constructor(
    code: AuthErrorCode = 'AUTH_REQUIRED',
    userMessage?: string,
    options?: { cause?: unknown },
  ) {
    const defaultMessages: Record<AuthErrorCode, string> = {
      AUTH_REQUIRED: 'Authentication is required. Please sign in or link your device.',
      SESSION_EXPIRED: 'Your session has expired. Please sign in or link your device again.',
      DEVICE_REVOKED: 'This device is no longer linked. Please pair it again.',
      INVALID_CREDENTIALS: 'Invalid email or password.',
    }
    super(userMessage ?? defaultMessages[code], 401, code, options)
  }
}

export class ValidationError extends AppError {
  constructor(userMessage = 'Invalid input provided.', options?: { cause?: unknown }) {
    super(userMessage, 400, 'VALIDATION_ERROR', options)
  }
}

export class ForbiddenError extends AppError {
  constructor(
    userMessage = 'You do not have permission to perform this action.',
    options?: { cause?: unknown },
  ) {
    super(userMessage, 403, 'FORBIDDEN', options)
  }
}

export class NotFoundError extends AppError {
  constructor(userMessage = 'The requested item was not found.', options?: { cause?: unknown }) {
    super(userMessage, 404, 'NOT_FOUND', options)
  }
}

export class ConflictError extends AppError {
  constructor(userMessage = 'This item already exists.', options?: { cause?: unknown }) {
    super(userMessage, 409, 'CONFLICT', options)
  }
}

export class RateLimitError extends AppError {
  constructor(
    userMessage = 'Too many requests. Please wait a moment and try again.',
    options?: { cause?: unknown },
  ) {
    super(userMessage, 429, 'RATE_LIMITED', options)
  }
}

export class ServiceError extends AppError {
  constructor(
    userMessage = 'Service is temporarily unavailable. Please try again.',
    status: 500 | 503 = 503,
    code: 'SERVICE_UNAVAILABLE' | 'DATABASE_ERROR' | 'INTERNAL_ERROR' =
      status === 503 ? 'SERVICE_UNAVAILABLE' : 'DATABASE_ERROR',
    options?: { cause?: unknown },
  ) {
    super(userMessage, status, code, options)
  }
}

export interface PostgrestErrorLike {
  code?: string | null
  message?: string | null
  details?: string | null
  hint?: string | null
  status?: number | null
}

const VALIDATION_PG_CODES = new Set([
  '22P02', // invalid_text_representation (e.g. bad UUID)
  '22003', // numeric_value_out_of_range
  '22007', // invalid_datetime_format
  '22008', // datetime_field_overflow
  '22001', // string_data_right_truncation
  '23502', // not_null_violation
  '23503', // foreign_key_violation
  '23514', // check_violation
  'PGRST100', // failed to parse query/logic tree
  'PGRST102', // invalid request body
  'PGRST204', // unknown column in payload
])

const UNAVAILABLE_PG_CODES = new Set([
  '08000',
  '08003',
  '08006',
  '53300', // too_many_connections
  '53400',
  '57P01', // admin_shutdown
  '57P02', // crash_shutdown
  '57P03', // cannot_connect_now
  'PGRST000',
  'PGRST001',
  'PGRST002',
  'PGRST003',
])

const CONNECTION_MESSAGE_PATTERN =
  /fetch failed|econnrefused|econnreset|etimedout|enotfound|network|timeout|temporarily unavailable|connection terminated|socket hang up/i

const ROW_COUNT_PATTERN = /contains\s+(\d+)\s+rows?/i

export interface MapPostgrestErrorOptions {
  notFoundMessage?: string
  conflictMessage?: string
  validationMessage?: string
  forbiddenMessage?: string
  fallbackMessage?: string
}

/**
 * Maps a Supabase / PostgREST / PostgreSQL error to a typed AppError with a
 * sanitized user-facing message. Raw SQL, table names, constraints, and auth
 * internals are never copied to the returned userMessage.
 */
export function mapPostgrestError(
  err: PostgrestErrorLike | unknown,
  options: MapPostgrestErrorOptions = {},
): AppError {
  if (err instanceof AppError) return err

  const pgErr = (typeof err === 'object' && err !== null ? err : {}) as PostgrestErrorLike
  const code = typeof pgErr.code === 'string' ? pgErr.code : ''
  const rawMessage = typeof pgErr.message === 'string' ? pgErr.message : ''
  const rawDetails = typeof pgErr.details === 'string' ? pgErr.details : ''
  const status = typeof pgErr.status === 'number' ? pgErr.status : null

  if (code === 'PGRST116') {
    // PostgREST uses PGRST116 for both 0 rows (not found) and >1 rows (multi-row
    // cardinality mismatch). Parse the reported row count from `details` so 0 rows
    // maps to 404 (even when `message` says "multiple (or no) rows") while any
    // count > 1 (e.g. 2, 10, 100) maps to 500 DATABASE_ERROR.
    const countMatch = ROW_COUNT_PATTERN.exec(rawDetails)
    if (countMatch) {
      const rowCount = Number.parseInt(countMatch[1], 10)
      if (rowCount > 1) {
        return new ServiceError(
          options.fallbackMessage ?? 'Unable to complete the request right now. Please try again.',
          500,
          'DATABASE_ERROR',
          { cause: err },
        )
      }
      return new NotFoundError(options.notFoundMessage ?? 'The requested item was not found.', {
        cause: err,
      })
    }
    return new NotFoundError(options.notFoundMessage ?? 'The requested item was not found.', {
      cause: err,
    })
  }

  if (code === '42501') {
    return new ForbiddenError(
      options.forbiddenMessage ?? 'You do not have permission to perform this action.',
      { cause: err },
    )
  }

  if (code === '23505') {
    return new ConflictError(options.conflictMessage ?? 'This item already exists.', {
      cause: err,
    })
  }

  if (VALIDATION_PG_CODES.has(code)) {
    return new ValidationError(options.validationMessage ?? 'Invalid input provided.', {
      cause: err,
    })
  }

  // Note: PGRST301 / PGRST302 on a server-signed userClient JWT indicates a
  // backend JWT/PostgREST config issue, never a revoked mobile device token.
  if (
    UNAVAILABLE_PG_CODES.has(code) ||
    code === 'PGRST301' ||
    code === 'PGRST302' ||
    (status !== null && status >= 500) ||
    CONNECTION_MESSAGE_PATTERN.test(rawMessage)
  ) {
    return new ServiceError(
      options.fallbackMessage ?? 'The service is temporarily unavailable. Please try again.',
      503,
      'SERVICE_UNAVAILABLE',
      { cause: err },
    )
  }

  return new ServiceError(
    options.fallbackMessage ?? 'Unable to complete the request right now. Please try again.',
    500,
    'DATABASE_ERROR',
    { cause: err },
  )
}

/**
 * Safely parses a JSON request body as a plain object, throwing a 400
 * ValidationError on malformed JSON or non-object payloads.
 */
export async function parseJsonObject(
  request: Request,
): Promise<Record<string, unknown>> {
  let parsed: unknown
  try {
    parsed = await request.json()
  } catch (err) {
    throw new ValidationError('Invalid JSON request body.', { cause: err })
  }

  if (typeof parsed !== 'object' || parsed === null || Array.isArray(parsed)) {
    throw new ValidationError('Request body must be a JSON object.')
  }

  return parsed as Record<string, unknown>
}

export function defaultCodeForStatus(status: number): ApiErrorCode {
  switch (status) {
    case 400:
      return 'VALIDATION_ERROR'
    case 401:
      return 'AUTH_REQUIRED'
    case 403:
      return 'FORBIDDEN'
    case 404:
      return 'NOT_FOUND'
    case 409:
      return 'CONFLICT'
    case 429:
      return 'RATE_LIMITED'
    case 503:
      return 'SERVICE_UNAVAILABLE'
    default:
      return status >= 500 ? 'INTERNAL_ERROR' : 'VALIDATION_ERROR'
  }
}
