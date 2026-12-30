import { resolveUser } from '@/lib/auth/resolve-user'
import {
  NotFoundError,
  ValidationError,
  mapPostgrestError,
  parseJsonObject,
} from '@/lib/api/errors'
import { withIdempotency } from '@/lib/api/idempotency'
import { handleApiError, ok } from '@/lib/api/response'
import { calculateMacros } from '@/lib/utils/macro-calc'
import { getMealTypeForTime } from '@/lib/utils/meal-time'
import { isValidCalendarDate, resolveCalendarDateForRequest } from '@/lib/utils/calendar-date'
import type { Food } from '@/lib/types/food'
import type { MealType } from '@/lib/types/log'
import type { MealTimeBoundaries } from '@/lib/types/settings'
import { ensureUserFood } from '@/lib/utils/ensure-user-food'

const VALID_MEAL_TYPES = new Set<MealType>(['breakfast', 'lunch', 'dinner', 'snack'])

function parseMealType(value: unknown): MealType | undefined {
  if (value === undefined || value === null || value === '') return undefined
  if (typeof value === 'string' && VALID_MEAL_TYPES.has(value as MealType)) {
    return value as MealType
  }
  throw new ValidationError('Invalid meal type.')
}

function parseServings(value: unknown): number {
  if (value === undefined || value === null) return 1
  if (typeof value !== 'number' || !Number.isFinite(value) || value <= 0) {
    throw new ValidationError('Servings must be a positive number.')
  }
  return value
}

function parseOptionalString(value: unknown, errorMessage: string): string | undefined {
  if (value === undefined || value === null) return undefined
  if (typeof value !== 'string') {
    throw new ValidationError(errorMessage)
  }
  return value
}

export async function GET(request: Request) {
  try {
    const { userId, supabase } = await resolveUser(request)
    const { searchParams } = new URL(request.url)
    const date = searchParams.get('date')

    if (!date) throw new ValidationError('Date is required.')
    if (!isValidCalendarDate(date)) {
      throw new ValidationError('Invalid date format, expected YYYY-MM-DD.')
    }

    const { data, error: dbError } = await supabase
      .from('daily_log')
      .select('*, food:foods(id, name, serving_size, brand), meal:meals(id, name, total_servings)')
      .eq('user_id', userId)
      .eq('date', date)
      .order('logged_at', { ascending: true })

    if (dbError) {
      throw mapPostgrestError(dbError, {
        fallbackMessage: 'Unable to load food log right now.',
      })
    }
    return ok(data)
  } catch (err) {
    return handleApiError(err)
  }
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

    const explicitMealType = parseMealType(body.meal_type)
    const servings = parseServings(body.servings)
    const mealId = typeof body.meal_id === 'string' && body.meal_id.trim() ? body.meal_id.trim() : null
    const foodId = typeof body.food_id === 'string' && body.food_id.trim() ? body.food_id.trim() : null

    if (!mealId && !foodId) {
      throw new ValidationError('Either food_id or meal_id is required.')
    }

    const idempotencyPayload = {
      date: resolvedDate.date,
      meal_type: explicitMealType ?? null,
      servings,
      meal_id: mealId,
      food_id: foodId,
    }

    return await withIdempotency(
      request,
      userId,
      'POST:/api/log',
      idempotencyPayload,
      async () => {
      // Get user settings for meal time boundaries when meal_type isn't explicit
      let mealType: MealType
      if (explicitMealType) {
        mealType = explicitMealType
      } else {
        const { data: settings, error: settingsError } = await supabase
          .from('user_settings')
          .select('meal_time_boundaries')
          .eq('user_id', userId)
          .maybeSingle()

        if (settingsError) {
          throw mapPostgrestError(settingsError, {
            fallbackMessage: 'Unable to log entry right now. Please try again.',
          })
        }

        mealType = getMealTypeForTime(
          undefined,
          settings?.meal_time_boundaries as MealTimeBoundaries | undefined,
          { timeZone: resolvedDate.timeZone },
        )
      }

      const date = resolvedDate.date

      if (mealId) {
        // Log a meal: look up meal + meal_foods + foods, calculate total macros, divide by total_servings
        const { data: meal, error: mealError } = await supabase
          .from('meals')
          .select('*, foods:meal_foods(*, food:foods(*))')
          .eq('id', mealId)
          .maybeSingle()

        if (mealError) {
          throw mapPostgrestError(mealError, {
            notFoundMessage: 'Meal not found.',
            fallbackMessage: 'Unable to log meal right now. Please try again.',
          })
        }
        if (!meal) throw new NotFoundError('Meal not found.')

        // Calculate total macros across all meal foods
        const mealTotals = (meal.foods || []).reduce(
          (acc: { calories: number; protein: number; carbs: number; fat: number }, mf: { servings: number; food: { calories: number; protein: number; carbs: number; fat: number } }) => ({
            calories: acc.calories + mf.food.calories * mf.servings,
            protein: acc.protein + mf.food.protein * mf.servings,
            carbs: acc.carbs + mf.food.carbs * mf.servings,
            fat: acc.fat + mf.food.fat * mf.servings,
          }),
          { calories: 0, protein: 0, carbs: 0, fat: 0 },
        )

        // Per-serving = total / total_servings, then multiply by requested servings
        const totalServings = (meal as unknown as { total_servings?: number }).total_servings || 1
        // Unrounded, so a later edit of a small amount does not scale up rounding
        const original = {
          base_servings: 1,
          base_calories: mealTotals.calories / totalServings,
          base_protein: mealTotals.protein / totalServings,
          base_carbs: mealTotals.carbs / totalServings,
          base_fat: mealTotals.fat / totalServings,
        }
        const macros = {
          calories: Math.round((mealTotals.calories / totalServings) * servings * 100) / 100,
          protein: Math.round((mealTotals.protein / totalServings) * servings * 100) / 100,
          carbs: Math.round((mealTotals.carbs / totalServings) * servings * 100) / 100,
          fat: Math.round((mealTotals.fat / totalServings) * servings * 100) / 100,
        }

        const { data, error: dbError } = await supabase
          .from('daily_log')
          .insert({
            user_id: userId,
            date,
            meal_id: mealId,
            meal_type: mealType,
            servings,
            ...macros,
            ...original,
          })
          .select('*, food:foods(id, name, serving_size, brand), meal:meals(id, name, total_servings)')
          .single()

        if (dbError) {
          throw mapPostgrestError(dbError, {
            fallbackMessage: 'Unable to log meal right now. Please try again.',
          })
        }
        return { data, status: 201 }
      }

      // Log a food
      const { data: food, error: foodError } = await supabase
        .from('foods')
        .select('*')
        .eq('id', foodId!)
        .maybeSingle()

      if (foodError) {
        throw mapPostgrestError(foodError, {
          notFoundMessage: 'Food not found.',
          fallbackMessage: 'Unable to log food right now. Please try again.',
        })
      }
      if (!food) throw new NotFoundError('Food not found.')

      // Ensure the user owns a copy of this food
      const ownedFoodId = await ensureUserFood(supabase, food as unknown as Food, userId)

      const macros = calculateMacros(food as unknown as Food, servings)

      const { data, error: dbError } = await supabase
        .from('daily_log')
        .insert({
          user_id: userId,
          date,
          food_id: ownedFoodId,
          meal_type: mealType,
          servings,
          ...macros,
          base_servings: 1,
          base_calories: (food as unknown as Food).calories,
          base_protein: (food as unknown as Food).protein,
          base_carbs: (food as unknown as Food).carbs,
          base_fat: (food as unknown as Food).fat,
        })
        .select('*, food:foods(id, name, serving_size, brand), meal:meals(id, name, total_servings)')
        .single()

      if (dbError) {
        throw mapPostgrestError(dbError, {
          fallbackMessage: 'Unable to log food right now. Please try again.',
        })
      }
      return { data, status: 201 }
    })
  } catch (err) {
    return handleApiError(err, 'Unable to log entry right now. Please try again.')
  }
}
