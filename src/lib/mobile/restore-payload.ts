import { ApiClientError } from '@/lib/mobile/api-client'
import type { DailyLogEntry } from '@/lib/types/log'

/** The body of `POST /api/log/restore` for a deleted entry. */
export function restorePayload(entry: DailyLogEntry) {
  const base = {
    base_servings: entry.base_servings,
    base_calories: entry.base_calories,
    base_protein: entry.base_protein,
    base_carbs: entry.base_carbs,
    base_fat: entry.base_fat,
  }

  return {
    id: entry.id,
    date: entry.date,
    meal_type: entry.meal_type,
    logged_at: entry.logged_at,
    food_id: entry.food_id,
    meal_id: entry.meal_id,
    servings: Number(entry.servings),
    calories: Number(entry.calories),
    protein: Number(entry.protein),
    carbs: Number(entry.carbs),
    fat: Number(entry.fat),
    // Absent on entries written before the snapshot existed
    ...Object.fromEntries(
      Object.entries(base)
        .filter(([, value]) => value !== null && value !== undefined)
        .map(([key, value]) => [key, Number(value)]),
    ),
  }
}

/** Only a food or meal that is gone makes undoing a delete hopeless. */
export function canRetryRestore(err: unknown): boolean {
  return !(err instanceof ApiClientError && err.status === 404)
}
