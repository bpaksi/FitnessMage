import { mapPostgrestError } from '@/lib/api/errors'
import { withIdempotency } from '@/lib/api/idempotency'
import { parseBody, withUser } from '@/lib/api/route-helpers'
import { createFoodSchema } from '@/lib/foods/schema'

export async function POST(request: Request) {
  return withUser(request, async ({ userId, supabase }) => {
    const { calories, protein, carbs, fat, ...fields } = await parseBody(request, createFoodSchema)
    const row = {
      ...fields,
      calories: calories ?? 0,
      protein: protein ?? 0,
      carbs: carbs ?? 0,
      fat: fat ?? 0,
      source: 'manual',
      user_id: userId,
    }

    return withIdempotency(request, userId, 'POST:/api/foods', row, async () => {
      const { data, error: dbError } = await supabase.from('foods').insert(row).select().single()

      if (dbError) {
        throw mapPostgrestError(dbError, {
          conflictMessage: 'You already have a food with this barcode.',
          fallbackMessage: 'Unable to save food right now. Please try again.',
        })
      }
      return { data, status: 201 }
    })
  }, 'Unable to save food right now. Please try again.')
}
