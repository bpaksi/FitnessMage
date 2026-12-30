import { resolveUser } from '@/lib/auth/resolve-user'
import { NotFoundError, mapPostgrestError } from '@/lib/api/errors'
import { handleApiError, ok } from '@/lib/api/response'
import { parseBody, withUser } from '@/lib/api/route-helpers'
import { foodIdSchema } from '@/lib/foods/schema'
import { saveMeal } from '@/lib/meals/save-meal'
import { updateMealSchema } from '@/lib/meals/schema'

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

export async function PUT(
  request: Request,
  { params }: { params: Promise<{ id: string }> },
) {
  return withUser(request, async ({ supabase }) => {
    const id = foodIdSchema.safeParse((await params).id)
    if (!id.success) throw new NotFoundError('Meal not found.')
    const meal = await parseBody(request, updateMealSchema)
    return ok({ id: await saveMeal(supabase, meal, { id: id.data, isNew: false }) })
  }, 'Unable to update meal right now. Please try again.')
}

export async function DELETE(
  request: Request,
  { params }: { params: Promise<{ id: string }> },
) {
  try {
    const { supabase } = await resolveUser(request)
    const { id } = await params

    // Ingredients go with it (ON DELETE CASCADE), in the same transaction
    const { error: dbError } = await supabase.from('meals').delete().eq('id', id)
    if (dbError) {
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
