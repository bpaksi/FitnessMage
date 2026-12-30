import { NextResponse } from 'next/server'
import {
  AppError,
  defaultCodeForStatus,
  type ApiErrorBody,
  type ApiErrorCode,
  type AuthErrorCode,
} from './errors'

export function ok<T>(data: T, status = 200) {
  return NextResponse.json(data, { status })
}

export function error(message: string, status = 400, code?: ApiErrorCode) {
  const body: ApiErrorBody = {
    error: message,
    code: code ?? defaultCodeForStatus(status),
  }
  return NextResponse.json(body, { status })
}

export function unauthorized(
  message = 'Authentication is required. Please sign in or link your device.',
  code: AuthErrorCode = 'AUTH_REQUIRED',
) {
  return error(message, 401, code)
}

export function forbidden(message = 'You do not have permission to perform this action.') {
  return error(message, 403, 'FORBIDDEN')
}

export function notFound(message = 'The requested item was not found.') {
  return error(message, 404, 'NOT_FOUND')
}

export function conflict(message = 'This item already exists.') {
  return error(message, 409, 'CONFLICT')
}

export function serviceUnavailable(
  message = 'The service is temporarily unavailable. Please try again.',
) {
  return error(message, 503, 'SERVICE_UNAVAILABLE')
}

export function handleApiError(
  err: unknown,
  fallbackMessage = 'Something went wrong. Please try again.',
) {
  if (err instanceof AppError) {
    if (err.status >= 500) {
      console.error(`[API ${err.status} ${err.code}]`, err.cause ?? err)
    }
    return error(err.userMessage, err.status, err.code)
  }

  if (err instanceof SyntaxError) {
    return error('Invalid JSON request body.', 400, 'VALIDATION_ERROR')
  }

  console.error('[API 500 INTERNAL_ERROR]', err)
  return error(fallbackMessage, 500, 'INTERNAL_ERROR')
}
