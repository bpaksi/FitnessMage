import { resolveUser } from '@/lib/auth/resolve-user'
import {
  NotFoundError,
  ValidationError,
  mapPostgrestError,
  parseJsonObject,
} from '@/lib/api/errors'
import { handleApiError, ok } from '@/lib/api/response'

export async function PATCH(
  request: Request,
  { params }: { params: Promise<{ id: string; foodId: string }> },
) {
  try {
    const { supabase } = await resolveUser(request)
    const { id: mealId, foodId } = await params
    const body = await parseJsonObject(request)

    if (typeof body.servings !== 'number' || !Number.isFinite(body.servings) || body.servings <= 0) {
      throw new ValidationError('Servings must be a positive number.')
    }

    const { data, error: dbError } = await supabase
      .from('meal_foods')
      .update({ servings: body.servings })
      .eq('id', foodId)
      .eq('meal_id', mealId)
      .select('*, food:foods(*)')
      .maybeSingle()

    if (dbError) {
      throw mapPostgrestError(dbError, {
        notFoundMessage: 'Meal ingredient not found.',
        fallbackMessage: 'Unable to update meal ingredient right now.',
      })
    }
    if (!data) {
      throw new NotFoundError('Meal ingredient not found.')
    }

    // Touch meal updated_at
    await supabase
      .from('meals')
      .update({ updated_at: new Date().toISOString() })
      .eq('id', mealId)

    return ok(data)
  } catch (err) {
    return handleApiError(err)
  }
}

export async function DELETE(
  request: Request,
  { params }: { params: Promise<{ id: string; foodId: string }> },
) {
  try {
    const { supabase } = await resolveUser(request)
    const { id: mealId, foodId } = await params

    const { error: dbError } = await supabase
      .from('meal_foods')
      .delete()
      .eq('id', foodId)
      .eq('meal_id', mealId)

    if (dbError) {
      throw mapPostgrestError(dbError, {
        notFoundMessage: 'Meal ingredient not found.',
        fallbackMessage: 'Unable to remove meal ingredient right now.',
      })
    }

    // Touch meal updated_at
    await supabase
      .from('meals')
      .update({ updated_at: new Date().toISOString() })
      .eq('id', mealId)

    return ok({ success: true })
  } catch (err) {
    return handleApiError(err)
  }
}
