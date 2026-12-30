import { resolveUser } from '@/lib/auth/resolve-user'
import {
  NotFoundError,
  ValidationError,
  mapPostgrestError,
  parseJsonObject,
} from '@/lib/api/errors'
import { handleApiError, ok } from '@/lib/api/response'
import { calculateMacros } from '@/lib/utils/macro-calc'
import type { Food } from '@/lib/types/food'
import type { MealType } from '@/lib/types/log'

const VALID_MEAL_TYPES = new Set<MealType>(['breakfast', 'lunch', 'dinner', 'snack'])

export async function PATCH(
  request: Request,
  { params }: { params: Promise<{ id: string }> },
) {
  try {
    const { userId, supabase } = await resolveUser(request)
    const { id } = await params
    const body = await parseJsonObject(request)

    if (body.servings === undefined && body.meal_type === undefined) {
      throw new ValidationError('At least one field (servings or meal_type) is required.')
    }

    if (
      body.servings !== undefined &&
      (typeof body.servings !== 'number' || !Number.isFinite(body.servings) || body.servings <= 0)
    ) {
      throw new ValidationError('Servings must be a positive number.')
    }

    if (
      body.meal_type !== undefined &&
      (typeof body.meal_type !== 'string' || !VALID_MEAL_TYPES.has(body.meal_type as MealType))
    ) {
      throw new ValidationError('Invalid meal type.')
    }

    // Get current entry
    const { data: entry, error: entryError } = await supabase
      .from('daily_log')
      .select('*, food:foods(*)')
      .eq('id', id)
      .eq('user_id', userId)
      .maybeSingle()

    if (entryError) {
      throw mapPostgrestError(entryError, {
        notFoundMessage: 'Log entry not found.',
        fallbackMessage: 'Unable to update entry right now. Please try again.',
      })
    }

    if (!entry) throw new NotFoundError('Log entry not found.')

    const updates: Record<string, unknown> = {}

    if (typeof body.servings === 'number') {
      updates.servings = body.servings
      if (entry.food) {
        const food = entry.food as unknown as Food
        const macros = calculateMacros(food, body.servings)
        updates.calories = macros.calories
        updates.protein = macros.protein
        updates.carbs = macros.carbs
        updates.fat = macros.fat
      } else if (entry.servings > 0) {
        const ratio = body.servings / entry.servings
        updates.calories = Math.round(Number(entry.calories) * ratio * 100) / 100
        updates.protein = Math.round(Number(entry.protein) * ratio * 100) / 100
        updates.carbs = Math.round(Number(entry.carbs) * ratio * 100) / 100
        updates.fat = Math.round(Number(entry.fat) * ratio * 100) / 100
      }
    }

    if (typeof body.meal_type === 'string') {
      updates.meal_type = body.meal_type
    }

    const { data, error: dbError } = await supabase
      .from('daily_log')
      .update(updates)
      .eq('id', id)
      .eq('user_id', userId)
      .select('*, food:foods(id, name, serving_size, brand), meal:meals(id, name, total_servings)')
      .maybeSingle()

    if (dbError) {
      throw mapPostgrestError(dbError, {
        notFoundMessage: 'Log entry not found.',
        fallbackMessage: 'Unable to update entry right now. Please try again.',
      })
    }
    if (!data) throw new NotFoundError('Log entry not found.')
    return ok(data)
  } catch (err) {
    return handleApiError(err, 'Unable to update entry right now. Please try again.')
  }
}

export async function DELETE(
  request: Request,
  { params }: { params: Promise<{ id: string }> },
) {
  try {
    const { userId, supabase } = await resolveUser(request)
    const { id } = await params

    const { error: dbError } = await supabase
      .from('daily_log')
      .delete()
      .eq('id', id)
      .eq('user_id', userId)

    if (dbError) {
      throw mapPostgrestError(dbError, {
        notFoundMessage: 'Log entry not found.',
        fallbackMessage: 'Unable to delete entry right now. Please try again.',
      })
    }
    return ok({ deleted: true })
  } catch (err) {
    return handleApiError(err, 'Unable to delete entry right now. Please try again.')
  }
}
