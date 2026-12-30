import { resolveUser } from '@/lib/auth/resolve-user'
import {
  NotFoundError,
  ValidationError,
  mapPostgrestError,
  parseJsonObject,
} from '@/lib/api/errors'
import { withIdempotency } from '@/lib/api/idempotency'
import { handleApiError } from '@/lib/api/response'
import { calculateMacros } from '@/lib/utils/macro-calc'
import { isValidCalendarDate } from '@/lib/utils/calendar-date'
import type { Food } from '@/lib/types/food'
import type { MealType } from '@/lib/types/log'
import { ensureUserFood } from '@/lib/utils/ensure-user-food'

const VALID_MEAL_TYPES = new Set<MealType>(['breakfast', 'lunch', 'dinner', 'snack'])

export async function POST(request: Request) {
  try {
    const { userId, supabase } = await resolveUser(request)
    const body = await parseJsonObject(request)
    const sourceDate = typeof body.sourceDate === 'string' ? body.sourceDate : ''
    const sourceMealType = typeof body.sourceMealType === 'string' ? body.sourceMealType : ''
    const targetDate = typeof body.targetDate === 'string' ? body.targetDate : ''
    const targetMealType =
      typeof body.targetMealType === 'string' && body.targetMealType
        ? body.targetMealType
        : undefined

    if (!sourceDate || !sourceMealType || !targetDate) {
      throw new ValidationError('sourceDate, sourceMealType, and targetDate are required.')
    }
    if (!isValidCalendarDate(sourceDate) || !isValidCalendarDate(targetDate)) {
      throw new ValidationError('Invalid date format, expected YYYY-MM-DD.')
    }
    if (
      !VALID_MEAL_TYPES.has(sourceMealType as MealType) ||
      (targetMealType && !VALID_MEAL_TYPES.has(targetMealType as MealType))
    ) {
      throw new ValidationError('Invalid meal type.')
    }

    const idempotencyPayload = {
      sourceDate,
      sourceMealType,
      targetDate,
      targetMealType: targetMealType ?? null,
    }

    return await withIdempotency(
      request,
      userId,
      'POST:/api/log/copy',
      idempotencyPayload,
      async () => {
      // Get source entries
      const { data: sourceEntries, error: sourceError } = await supabase
        .from('daily_log')
        .select('food_id, meal_id, servings, meal_type, calories, protein, carbs, fat, food:foods(*)')
        .eq('user_id', userId)
        .eq('date', sourceDate)
        .eq('meal_type', sourceMealType)

      if (sourceError) {
        throw mapPostgrestError(sourceError, {
          fallbackMessage: 'Unable to copy meal right now. Please try again.',
        })
      }
      if (!sourceEntries || sourceEntries.length === 0) {
        throw new NotFoundError('No entries found for the selected source meal.')
      }

      // Create new entries with fresh macro snapshots, ensuring user-owned copies
      const newEntries = await Promise.all(
        sourceEntries.map(async (entry) => {
          if (entry.food) {
            const food = entry.food as unknown as Food
            const ownedFoodId = await ensureUserFood(supabase, food, userId)
            const macros = calculateMacros(food, entry.servings)
            return {
              user_id: userId,
              date: targetDate,
              food_id: ownedFoodId,
              meal_id: null,
              meal_type: targetMealType || entry.meal_type,
              servings: entry.servings,
              ...macros,
            }
          }
          return {
            user_id: userId,
            date: targetDate,
            food_id: null,
            meal_id: entry.meal_id,
            meal_type: targetMealType || entry.meal_type,
            servings: entry.servings,
            calories: entry.calories,
            protein: entry.protein,
            carbs: entry.carbs,
            fat: entry.fat,
          }
        }),
      )

      const { data, error: insertError } = await supabase
        .from('daily_log')
        .insert(newEntries)
        .select('*, food:foods(id, name, serving_size, brand), meal:meals(id, name, total_servings)')

      if (insertError) {
        throw mapPostgrestError(insertError, {
          fallbackMessage: 'Unable to copy meal right now. Please try again.',
        })
      }
      return { data, status: 201 }
    })
  } catch (err) {
    return handleApiError(err, 'Unable to copy meal right now. Please try again.')
  }
}
