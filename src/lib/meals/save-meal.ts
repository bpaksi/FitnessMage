import type { SupabaseClient } from '@supabase/supabase-js'
import { mapPostgrestError } from '@/lib/api/errors'
import type { Database } from '@/lib/supabase'
import type { SaveMealInput } from '@/lib/types/meal'

/**
 * Write a meal and its full ingredient list in one transaction (`save_meal`).
 * Returns only after the database has committed; on any error nothing changed.
 */
export async function saveMeal(
  supabase: SupabaseClient<Database>,
  meal: SaveMealInput,
  target: { id?: string; isNew: boolean },
): Promise<string> {
  const { data, error } = await supabase.rpc('save_meal', {
    p_name: meal.name,
    p_total_servings: meal.total_servings,
    p_foods: meal.foods,
    p_meal_id: target.id,
    p_is_new: target.isNew,
  })

  if (error) {
    // P0002 = no_data_found, raised when the meal is not the caller's
    throw mapPostgrestError(error.code === 'P0002' ? { code: 'PGRST116' } : error, {
      notFoundMessage: 'Meal not found.',
      // The request is validated before this, which leaves a missing food
      validationMessage: 'An ingredient is no longer available. Remove it and try again.',
      fallbackMessage: 'Unable to save meal right now. Please try again.',
    })
  }
  return data
}
