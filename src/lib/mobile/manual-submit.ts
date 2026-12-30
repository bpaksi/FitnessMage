import { createIdempotencyKey, getUserErrorMessage, isAuthLossError } from './api-client'
import type { Food } from '@/lib/types/food'
import type { SheetActionResult } from '@/components/mobile/track/edit-entry-sheet'

export interface ManualSubmitState {
  inFlight: boolean
  payloadKey: string | null
  createIdempotencyKey: string | null
  logIdempotencyKey: string | null
  createdFood: Food | null
}

export function createInitialManualSubmitState(): ManualSubmitState {
  return {
    inFlight: false,
    payloadKey: null,
    createIdempotencyKey: null,
    logIdempotencyKey: null,
    createdFood: null,
  }
}

export type ManualSubmitOutcome =
  | { status: 'ignored_in_flight' }
  | { status: 'succeeded' }
  | { status: 'failed'; errorMessage: string; isAuthLoss: boolean }

/**
 * Coordinates manual food creation + logging across retries and draft edits:
 * - Refuses overlapping concurrent submissions while in-flight.
 * - Reuses a stable idempotency key (and already-created Food) ONLY when the
 *   current form payload matches the prior attempt.
 * - Immediately invalidates any previous `createdFood` and generates fresh
 *   idempotency keys as soon as the user edits the draft.
 */
export async function submitManualFoodDraft<TValues>(options: {
  state: ManualSubmitState
  values: TValues
  createFood: (values: TValues, idempotencyKey: string) => Promise<Food>
  logFood: (food: Food, idempotencyKey: string) => Promise<SheetActionResult>
}): Promise<ManualSubmitOutcome> {
  const { state, values, createFood, logFood } = options

  if (state.inFlight) {
    return { status: 'ignored_in_flight' }
  }

  state.inFlight = true
  try {
    const nextPayloadKey = JSON.stringify(values)
    if (state.payloadKey !== nextPayloadKey) {
      // Draft changed — discard any previously created food and mint fresh keys
      state.payloadKey = nextPayloadKey
      state.createdFood = null
      state.createIdempotencyKey = createIdempotencyKey()
      state.logIdempotencyKey = createIdempotencyKey()
    }

    const createKey = state.createIdempotencyKey ?? createIdempotencyKey()
    const logKey = state.logIdempotencyKey ?? createIdempotencyKey()
    state.createIdempotencyKey = createKey
    state.logIdempotencyKey = logKey

    const food = state.createdFood ?? (await createFood(values, createKey))
    state.createdFood = food

    const logResult = await logFood(food, logKey)
    if (logResult.ok) {
      state.payloadKey = null
      state.createdFood = null
      state.createIdempotencyKey = null
      state.logIdempotencyKey = null
      return { status: 'succeeded' }
    }

    return {
      status: 'failed',
      isAuthLoss: Boolean(logResult.isAuthLoss),
      errorMessage: logResult.errorMessage ?? 'Unable to log food. Please try again.',
    }
  } catch (err) {
    return {
      status: 'failed',
      isAuthLoss: isAuthLossError(err),
      errorMessage: getUserErrorMessage(err, 'Unable to create food. Please try again.'),
    }
  } finally {
    state.inFlight = false
  }
}
