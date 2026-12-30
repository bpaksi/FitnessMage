import { describe, expect, it } from 'vitest'
import { ApiClientError } from './api-client'
import { canRetryRestore } from './restore-payload'

const failure = (status: number) =>
  new ApiClientError({
    message: 'No.', status, code: 'REQUEST_FAILED', kind: 'unknown', retryable: false, isAuthLoss: false,
  })

describe('canRetryRestore', () => {
  it('gives up only when the food or meal is gone', () => {
    expect(canRetryRestore(failure(404))).toBe(false)
    expect(canRetryRestore(failure(409))).toBe(true)
    expect(canRetryRestore(new Error('offline'))).toBe(true)
  })
})
