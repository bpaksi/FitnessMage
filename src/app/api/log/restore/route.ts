import { z } from 'zod'
import { ConflictError, NotFoundError, mapPostgrestError } from '@/lib/api/errors'
import { ok } from '@/lib/api/response'
import { parseBody, withUser } from '@/lib/api/route-helpers'
import { isValidCalendarDate } from '@/lib/utils/calendar-date'

const ENTRY_SELECT =
  '*, food:foods(id, name, serving_size, brand), meal:meals(id, name, total_servings)'
const FAILED = 'Unable to restore entry. Please try again.'

const amount = z.number().nonnegative()

const restoreSchema = z
  .strictObject({
    id: z.guid(),
    date: z.string().refine(isValidCalendarDate, 'Invalid date format, expected YYYY-MM-DD.'),
    meal_type: z.enum(['breakfast', 'lunch', 'dinner', 'snack']),
    logged_at: z.iso.datetime({ offset: true }),
    food_id: z.guid().nullable(),
    meal_id: z.guid().nullable(),
    servings: z.number().positive(),
    calories: amount,
    protein: amount,
    carbs: amount,
    fat: amount,
    base_servings: z.number().positive().optional(),
    base_calories: amount.optional(),
    base_protein: amount.optional(),
    base_carbs: amount.optional(),
    base_fat: amount.optional(),
  })
  .refine((e) => (e.food_id === null) !== (e.meal_id === null), 'Exactly one of food_id or meal_id is required.')
  // A partial snapshot would be completed from the scaled values and skew later edits
  .refine((e) => {
    const given = [e.base_servings, e.base_calories, e.base_protein, e.base_carbs, e.base_fat]
      .filter((v) => v !== undefined).length
    return given === 0 || given === 5
  }, 'Original nutrition must be complete or omitted.')

/**
 * Puts a deleted entry back as it was: same id, time, type and values. Nothing
 * is recalculated, so a recipe changed since then does not alter the entry.
 * Safe to retry: the id makes a second call return the restored row.
 */
export async function POST(request: Request) {
  return withUser(
    request,
    async ({ userId, supabase }) => {
      const entry = await parseBody(request, restoreSchema)

      const reference = entry.food_id
        ? supabase.from('foods').select('id').eq('id', entry.food_id)
        : supabase.from('meals').select('id').eq('id', entry.meal_id!).eq('user_id', userId)
      const { data: found, error: referenceError } = await reference.maybeSingle()
      if (referenceError) throw mapPostgrestError(referenceError, { fallbackMessage: FAILED })
      if (!found) {
        throw new NotFoundError(
          `This ${entry.food_id ? 'food' : 'saved meal'} no longer exists, so the entry can't be restored.`,
        )
      }

      const { data, error } = await supabase
        .from('daily_log')
        .insert({ ...entry, user_id: userId })
        .select(ENTRY_SELECT)
        .single()
      if (!error) return ok(data, 201)
      if (error.code !== '23505') throw mapPostgrestError(error, { fallbackMessage: FAILED })

      // Already restored by an earlier attempt
      const { data: existing, error: existingError } = await supabase
        .from('daily_log')
        .select(ENTRY_SELECT)
        .eq('id', entry.id)
        .eq('user_id', userId)
        .maybeSingle()
      if (existingError) throw mapPostgrestError(existingError, { fallbackMessage: FAILED })
      if (!existing) throw new ConflictError(FAILED)
      return ok(existing)
    },
    FAILED,
  )
}
