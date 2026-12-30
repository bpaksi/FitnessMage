import { resolveUser } from '@/lib/auth/resolve-user'
import {
  ConflictError,
  NotFoundError,
  ValidationError,
  mapPostgrestError,
  parseJsonObject,
} from '@/lib/api/errors'
import { handleApiError, ok } from '@/lib/api/response'

export async function GET(
  request: Request,
  { params }: { params: Promise<{ id: string }> },
) {
  try {
    const { userId, supabase } = await resolveUser(request)
    const { id } = await params

    const { data, error: dbError } = await supabase
      .from('meals')
      .select('*, foods:meal_foods(*, food:foods(*))')
      .eq('id', id)
      .eq('user_id', userId)
      .maybeSingle()

    if (dbError) {
      throw mapPostgrestError(dbError, {
        notFoundMessage: 'Meal not found.',
        fallbackMessage: 'Unable to load meal right now.',
      })
    }
    if (!data) {
      throw new NotFoundError('Meal not found.')
    }
    return ok(data)
  } catch (err) {
    return handleApiError(err)
  }
}

export async function PATCH(
  request: Request,
  { params }: { params: Promise<{ id: string }> },
) {
  try {
    const { supabase } = await resolveUser(request)
    const { id } = await params
    const body = await parseJsonObject(request)

    const updateData: Record<string, unknown> = { updated_at: new Date().toISOString() }
    if (body.name !== undefined) {
      if (typeof body.name !== 'string' || !body.name.trim()) {
        throw new ValidationError('Meal name cannot be empty.')
      }
      updateData.name = body.name.trim()
    }
    if (body.total_servings !== undefined) {
      if (typeof body.total_servings !== 'number' || !Number.isFinite(body.total_servings) || body.total_servings <= 0) {
        throw new ValidationError('Total servings must be a positive number.')
      }
      updateData.total_servings = body.total_servings
    }

    const { data, error: dbError } = await supabase
      .from('meals')
      .update(updateData)
      .eq('id', id)
      .select('*, foods:meal_foods(*, food:foods(*))')
      .maybeSingle()

    if (dbError) {
      throw mapPostgrestError(dbError, {
        notFoundMessage: 'Meal not found.',
        fallbackMessage: 'Unable to update meal right now.',
      })
    }
    if (!data) {
      throw new NotFoundError('Meal not found.')
    }
    return ok(data)
  } catch (err) {
    return handleApiError(err)
  }
}

export async function DELETE(
  request: Request,
  { params }: { params: Promise<{ id: string }> },
) {
  try {
    const { supabase } = await resolveUser(request)
    const { id } = await params

    // One statement: meal_foods cascade with the meal. A logged meal cannot be
    // deleted (the log requires its reference), so it keeps its ingredients.
    const { error: dbError } = await supabase.from('meals').delete().eq('id', id)
    if (dbError) {
      if (dbError.code === '23514') {
        throw new ConflictError(
          "This meal is in your food log, so it can't be deleted.",
          { cause: dbError },
        )
      }
      throw mapPostgrestError(dbError, {
        notFoundMessage: 'Meal not found.',
        fallbackMessage: 'Unable to delete meal right now.',
      })
    }
    return ok({ success: true })
  } catch (err) {
    return handleApiError(err)
  }
}
