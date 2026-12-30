import { resolveUser } from '@/lib/auth/resolve-user'
import { ValidationError, mapPostgrestError, parseJsonObject } from '@/lib/api/errors'
import { handleApiError, ok } from '@/lib/api/response'

export async function POST(
  request: Request,
  { params }: { params: Promise<{ id: string }> },
) {
  try {
    const { supabase } = await resolveUser(request)
    const { id: mealId } = await params
    const body = await parseJsonObject(request)

    const foodId = typeof body.food_id === 'string' ? body.food_id.trim() : ''
    if (!foodId) {
      throw new ValidationError('food_id is required.')
    }

    const servings = body.servings === undefined ? 1 : Number(body.servings)
    if (!Number.isFinite(servings) || servings <= 0) {
      throw new ValidationError('Servings must be a positive number.')
    }

    const { data, error: dbError } = await supabase
      .from('meal_foods')
      .insert({
        meal_id: mealId,
        food_id: foodId,
        servings,
      })
      .select('*, food:foods(*)')
      .single()

    if (dbError) {
      throw mapPostgrestError(dbError, {
        conflictMessage: 'This food is already in the meal.',
        fallbackMessage: 'Unable to add food to meal right now.',
      })
    }

    // Touch meal updated_at
    await supabase
      .from('meals')
      .update({ updated_at: new Date().toISOString() })
      .eq('id', mealId)

    return ok(data, 201)
  } catch (err) {
    return handleApiError(err)
  }
}
