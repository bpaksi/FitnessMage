import { ok, error } from '@/lib/api/response'
import { parseBody, withUser } from '@/lib/api/route-helpers'
import { createFoodSchema } from '@/lib/foods/schema'

export async function POST(request: Request) {
  return withUser(request, async ({ userId, supabase }) => {
    const body = await parseBody(request, createFoodSchema)
    if (!body.ok) return body.response

    const { calories, protein, carbs, fat, ...fields } = body.data

    const { data, error: dbError } = await supabase
      .from('foods')
      .insert({
        ...fields,
        calories: calories ?? 0,
        protein: protein ?? 0,
        carbs: carbs ?? 0,
        fat: fat ?? 0,
        source: 'manual',
        user_id: userId,
      })
      .select()
      .single()

    if (dbError) {
      if (dbError.code === '23505') return error('You already have a food with this barcode', 409)
      return error('Failed to create food', 500)
    }
    return ok(data, 201)
  })
}
