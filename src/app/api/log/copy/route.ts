import { resolveUser } from '@/lib/auth/resolve-user'
import {
  NotFoundError,
  ValidationError,
  mapPostgrestError,
  parseJsonObject,
} from '@/lib/api/errors'
import { withIdempotency } from '@/lib/api/idempotency'
import { handleApiError } from '@/lib/api/response'
import { isValidCalendarDate } from '@/lib/utils/calendar-date'
import type { MealType } from '@/lib/types/log'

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
        .select('food_id, meal_id, servings, meal_type, calories, protein, carbs, fat, base_servings, base_calories, base_protein, base_carbs, base_fat, food:foods(id), meal:meals(id)')
        .eq('user_id', userId)
        .eq('date', sourceDate)
        .eq('meal_type', sourceMealType)
        .order('logged_at', { ascending: true })

      if (sourceError) {
        throw mapPostgrestError(sourceError, {
          fallbackMessage: 'Unable to copy meal right now. Please try again.',
        })
      }
      if (!sourceEntries || sourceEntries.length === 0) {
        throw new NotFoundError('No entries found for the selected source meal.')
      }

      // Copy each entry's own snapshot, so a changed food or recipe does not alter
      // what was eaten. The single insert below writes all of them or none.
      const newEntries = sourceEntries.map((entry) => {
        if (entry.food_id ? !entry.food : !entry.meal) {
          throw new NotFoundError(
            'A food or saved meal in this group is no longer available. Nothing was copied.',
          )
        }
        return {
          user_id: userId,
          date: targetDate,
          food_id: entry.food_id,
          meal_id: entry.meal_id,
          meal_type: targetMealType || entry.meal_type,
          servings: entry.servings,
          calories: entry.calories,
          protein: entry.protein,
          carbs: entry.carbs,
          fat: entry.fat,
          // The original nutrition goes along; a row without one gets the database's
          ...(entry.base_servings === null || entry.base_servings === undefined
            ? {}
            : {
                base_servings: entry.base_servings,
                base_calories: entry.base_calories,
                base_protein: entry.base_protein,
                base_carbs: entry.base_carbs,
                base_fat: entry.base_fat,
              }),
        }
      })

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
