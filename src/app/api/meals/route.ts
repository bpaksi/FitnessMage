import { resolveUser } from '@/lib/auth/resolve-user'
import { ValidationError, mapPostgrestError, parseJsonObject } from '@/lib/api/errors'
import { handleApiError, ok } from '@/lib/api/response'
import type { CreateMealInput } from '@/lib/types/meal'

export async function GET(request: Request) {
  try {
    const { userId, supabase } = await resolveUser(request)

    const { data, error: dbError } = await supabase
      .from('meals')
      .select('*, foods:meal_foods(*, food:foods(*))')
      .eq('user_id', userId)
      .order('updated_at', { ascending: false })

    if (dbError) {
      throw mapPostgrestError(dbError, {
        fallbackMessage: 'Unable to load meals right now.',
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
    const rawBody = await parseJsonObject(request)
    const body = rawBody as unknown as CreateMealInput

    if (typeof body.name !== 'string' || !body.name.trim()) {
      throw new ValidationError('Meal name is required.')
    }

    const totalServings =
      body.total_servings === undefined ? 1 : Number(body.total_servings)
    if (!Number.isFinite(totalServings) || totalServings <= 0) {
      throw new ValidationError('Total servings must be a positive number.')
    }

    // Insert meal
    const { data: meal, error: mealError } = await supabase
      .from('meals')
      .insert({
        user_id: userId,
        name: body.name.trim(),
        total_servings: totalServings,
      })
      .select()
      .single()

    if (mealError) {
      throw mapPostgrestError(mealError, {
        fallbackMessage: 'Unable to create meal right now. Please try again.',
      })
    }

    // Insert meal_foods
    if (Array.isArray(body.foods) && body.foods.length > 0) {
      const mealFoods = body.foods.map((f) => ({
        meal_id: meal.id,
        food_id: f.food_id,
        servings: f.servings,
      }))

      const { error: foodsError } = await supabase.from('meal_foods').insert(mealFoods)
      if (foodsError) {
        throw mapPostgrestError(foodsError, {
          fallbackMessage: 'Unable to save meal ingredients right now. Please try again.',
        })
      }
    }

    // Return joined result
    const { data: result, error: fetchError } = await supabase
      .from('meals')
      .select('*, foods:meal_foods(*, food:foods(*))')
      .eq('id', meal.id)
      .single()

    if (fetchError) {
      throw mapPostgrestError(fetchError, {
        fallbackMessage: 'Unable to load created meal right now.',
      })
    }
    return ok(result, 201)
  } catch (err) {
    return handleApiError(err, 'Unable to create meal right now. Please try again.')
  }
}
