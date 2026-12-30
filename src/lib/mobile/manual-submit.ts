import { createIdempotencyKey, getUserErrorMessage, isAuthLossError } from './api-client'
import type { Food } from '@/lib/types/food'
import type { MealType } from '@/lib/types/log'
import type { SheetActionResult } from '@/components/mobile/track/edit-entry-sheet'

export interface ManualSubmitState {
  inFlight: boolean
  foodPayloadKey: string | null
  logPayloadKey: string | null
  createIdempotencyKey: string | null
  logIdempotencyKey: string | null
  createdFood: Food | null
}

export function createInitialManualSubmitState(): ManualSubmitState {
  return {
    inFlight: false,
    foodPayloadKey: null,
    logPayloadKey: null,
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
 * Coordinates manual food creation + logging across retries, draft edits,
 * and meal/date changes:
 * - Refuses overlapping concurrent submissions while in-flight.
 * - Reuses `createdFood` and `createIdempotencyKey` ONLY when the food form
 *   payload matches the prior attempt.
 * - Reuses `logIdempotencyKey` ONLY when food payload + targetDate + targetMealType
 *   all match; changing date or meal type mints a fresh log idempotency key so
 *   switching Breakfast -> Lunch never replays the Breakfast entry.
 */
export async function submitManualFoodDraft<TValues>(options: {
  state: ManualSubmitState
  values: TValues
  targetDate: string
  targetMealType: MealType
  createFood: (values: TValues, idempotencyKey: string) => Promise<Food>
  logFood: (food: Food, idempotencyKey: string) => Promise<SheetActionResult>
}): Promise<ManualSubmitOutcome> {
  const { state, values, targetDate, targetMealType, createFood, logFood } = options

  if (state.inFlight) {
    return { status: 'ignored_in_flight' }
  }

  state.inFlight = true
  try {
    const nextFoodPayloadKey = JSON.stringify(values)
    const nextLogPayloadKey = JSON.stringify({
      food: nextFoodPayloadKey,
      targetDate,
      targetMealType,
    })

    if (state.foodPayloadKey !== nextFoodPayloadKey) {
      // Food draft changed — discard any previously created food and mint fresh keys
      state.foodPayloadKey = nextFoodPayloadKey
      state.createdFood = null
      state.createIdempotencyKey = createIdempotencyKey()
      state.logPayloadKey = nextLogPayloadKey
      state.logIdempotencyKey = createIdempotencyKey()
    } else if (state.logPayloadKey !== nextLogPayloadKey) {
      // Same food, but target date or meal type changed — mint a fresh log key
      state.logPayloadKey = nextLogPayloadKey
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
      state.foodPayloadKey = null
      state.logPayloadKey = null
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
