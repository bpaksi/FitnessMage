import { ok, error } from '@/lib/api/response'
import { parseBody, withUser } from '@/lib/api/route-helpers'
import { foodIdSchema, updateFoodSchema } from '@/lib/foods/schema'
import type { AuthResult } from '@/lib/auth/types'
import { mapPostgrestError } from '@/lib/api/errors'

type Context = { params: Promise<{ id: string }> }

/** The response to send when the food is not the caller's to change. */
async function ownershipError({ supabase, userId }: AuthResult, id: string) {
  const { data, error: dbError } = await supabase
    .from('foods')
    .select('user_id')
    .eq('id', id)
    .maybeSingle()

  if (dbError) throw mapPostgrestError(dbError, { fallbackMessage: 'Failed to load food.' })
  // Another user's food is hidden by RLS, so it looks the same as a missing one
  if (!data) return error('Food not found', 404)
  if (data.user_id !== userId) return error('Shared catalog foods are read-only', 403)
  return null
}

export async function GET(request: Request, { params }: Context) {
  return withUser(request, async ({ supabase }) => {
    const { id } = await params
    if (!foodIdSchema.safeParse(id).success) return error('Food not found', 404)

    const { data, error: dbError } = await supabase
      .from('foods')
      .select('*')
      .eq('id', id)
      .maybeSingle()

    if (dbError) throw mapPostgrestError(dbError, { fallbackMessage: 'Failed to load food.' })
    if (!data) return error('Food not found', 404)
    return ok(data)
  })
}

export async function PUT(request: Request, { params }: Context) {
  return withUser(request, async (auth) => {
    const { id } = await params
    if (!foodIdSchema.safeParse(id).success) return error('Food not found', 404)

    const updates = await parseBody(request, updateFoodSchema)

    const denied = await ownershipError(auth, id)
    if (denied) return denied

    const { data, error: dbError } = await auth.supabase
      .from('foods')
      .update(updates)
      .eq('id', id)
      .eq('user_id', auth.userId)
      .select()
      .single()

    if (dbError) {
      throw mapPostgrestError(dbError, {
        notFoundMessage: 'Food not found.',
        conflictMessage: 'You already have a food with this barcode.',
        fallbackMessage: 'Unable to update food right now. Please try again.',
      })
    }
    return ok(data)
  })
}

export async function DELETE(request: Request, { params }: Context) {
  return withUser(request, async (auth) => {
    const { id } = await params
    if (!foodIdSchema.safeParse(id).success) return error('Food not found', 404)

    const denied = await ownershipError(auth, id)
    if (denied) return denied

    const { error: dbError } = await auth.supabase
      .from('foods')
      .delete()
      .eq('id', id)
      .eq('user_id', auth.userId)

    if (dbError) {
      // Raised by the database for a food in a saved meal (reports read its foods)
      if (dbError.code === '23503') {
        return error('This food is used in a saved meal. Remove it from the meal first.', 409)
      }
      // daily_log requires a food or a meal, so a logged food cannot be removed
      if (dbError.code === '23514') {
        return error('This food is in your log and cannot be deleted', 409)
      }
      throw mapPostgrestError(dbError, {
        fallbackMessage: 'Unable to delete food right now. Please try again.',
      })
    }
    return ok({ success: true })
  })
}
