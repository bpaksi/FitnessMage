import { resolveUser } from '@/lib/auth/resolve-user'
import { mapPostgrestError } from '@/lib/api/errors'
import { handleApiError, ok } from '@/lib/api/response'
import { parseBody, withUser } from '@/lib/api/route-helpers'
import { saveMeal } from '@/lib/meals/save-meal'
import { createMealSchema } from '@/lib/meals/schema'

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
  return withUser(request, async ({ supabase }) => {
    const { id, ...meal } = await parseBody(request, createMealSchema)
    return ok({ id: await saveMeal(supabase, meal, { id, isNew: true }) }, 201)
  }, 'Unable to create meal right now. Please try again.')
}
