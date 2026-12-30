import { resolveUser } from '@/lib/auth/resolve-user'
import {
  NotFoundError,
  ValidationError,
  mapPostgrestError,
  parseJsonObject,
} from '@/lib/api/errors'
import { withIdempotency } from '@/lib/api/idempotency'
import { handleApiError } from '@/lib/api/response'
import { getMealTypeForTime } from '@/lib/utils/meal-time'
import { resolveCalendarDateForRequest } from '@/lib/utils/calendar-date'
import { ensureUserFood } from '@/lib/utils/ensure-user-food'
import type { Food } from '@/lib/types/food'
import type { MealType } from '@/lib/types/log'
import type { MealTimeBoundaries } from '@/lib/types/settings'

const VALID_MEAL_TYPES = new Set<MealType>(['breakfast', 'lunch', 'dinner', 'snack'])

function parseOptionalString(value: unknown, errorMessage: string): string | undefined {
  if (value === undefined || value === null) return undefined
  if (typeof value !== 'string') {
    throw new ValidationError(errorMessage)
  }
  return value
}

export async function POST(request: Request) {
  try {
    const { userId, supabase } = await resolveUser(request)
    const body = await parseJsonObject(request)

    const rawDate = parseOptionalString(body.date, 'Invalid date format, expected YYYY-MM-DD.')
    const rawTimeZone = parseOptionalString(body.timezone, 'Invalid timezone.')

    const resolvedDate = resolveCalendarDateForRequest({
      date: rawDate,
      timeZone: rawTimeZone,
      request,
    })
    if (!resolvedDate.ok) throw new ValidationError(resolvedDate.error)

    if (
      body.meal_type !== undefined &&
      (typeof body.meal_type !== 'string' || !VALID_MEAL_TYPES.has(body.meal_type as MealType))
    ) {
      throw new ValidationError('Invalid meal type.')
    }

    const servings = body.servings === undefined ? 1 : Number(body.servings)
    if (!Number.isFinite(servings) || servings <= 0) {
      throw new ValidationError('Servings must be a positive number.')
    }

    const idempotencyPayload = {
      date: resolvedDate.date,
      meal_type: typeof body.meal_type === 'string' ? body.meal_type : null,
      servings,
    }

    return await withIdempotency(
      request,
      userId,
      'POST:/api/log/water',
      idempotencyPayload,
      async () => {
      // Find the system Water food
      const { data: waterRows, error: foodError } = await supabase
        .from('foods')
        .select('*')
        .eq('name', 'Water')
        // Only the seeded row: a catalog product may also be named "Water"
        .eq('source', 'manual')
        .is('barcode', null)
        .is('user_id', null)
        .order('created_at', { ascending: true })
        .order('id', { ascending: true })
        .limit(1)

      if (foodError) {
        throw mapPostgrestError(foodError, {
          notFoundMessage: 'Water food not found.',
          fallbackMessage: 'Unable to log water right now. Please try again.',
        })
      }
      const waterFood = waterRows?.[0] ?? null
      if (!waterFood) throw new NotFoundError('Water food not found.')

      const ownedFoodId = await ensureUserFood(supabase, waterFood as unknown as Food, userId)

      let mealType: MealType
      if (typeof body.meal_type === 'string') {
        mealType = body.meal_type as MealType
      } else {
        const { data: settings, error: settingsError } = await supabase
          .from('user_settings')
          .select('meal_time_boundaries')
          .eq('user_id', userId)
          .maybeSingle()

        if (settingsError) {
          throw mapPostgrestError(settingsError, {
            fallbackMessage: 'Unable to log water right now. Please try again.',
          })
        }

        mealType = getMealTypeForTime(
          undefined,
          settings?.meal_time_boundaries as MealTimeBoundaries | undefined,
          { timeZone: resolvedDate.timeZone },
        )
      }

      const date = resolvedDate.date

      const { data, error: dbError } = await supabase
        .from('daily_log')
        .insert({
          user_id: userId,
          date,
          food_id: ownedFoodId,
          meal_type: mealType,
          servings,
          calories: 0,
          protein: 0,
          carbs: 0,
          fat: 0,
        })
        .select('*, food:foods(id, name, serving_size, brand), meal:meals(id, name, total_servings)')
        .single()

      if (dbError) {
        throw mapPostgrestError(dbError, {
          fallbackMessage: 'Unable to log water right now. Please try again.',
        })
      }
      return { data, status: 201 }
    })
  } catch (err) {
    return handleApiError(err, 'Unable to log water right now. Please try again.')
  }
}
