import { ok } from '@/lib/api/response'
import { withUser } from '@/lib/api/route-helpers'
import { mapPostgrestError } from '@/lib/api/errors'

export async function GET(request: Request) {
  return withUser(request, async ({ userId, supabase }) => {

    // 1. Get user's manual foods
    const { data: manualFoods, error: manualError } = await supabase
      .from('foods')
      .select('*')
      .eq('source', 'manual')
      .eq('user_id', userId)

    if (manualError) throw mapPostgrestError(manualError, { fallbackMessage: 'Failed to load food library.' })

    // 2. Get distinct food_ids from the user's daily log
    const { data: logEntries, error: logError } = await supabase
      .from('daily_log')
      .select('food_id')
      .eq('user_id', userId)
      .not('food_id', 'is', null)

    if (logError) throw mapPostgrestError(logError, { fallbackMessage: 'Failed to load food library.' })

    const manualIds = new Set((manualFoods || []).map((f) => f.id))
    const loggedFoodIds = [...new Set(
      (logEntries || [])
        .map((e) => e.food_id)
        .filter((id): id is string => id !== null && !manualIds.has(id)),
    )]

    // 3. Fetch logged foods not already in manual list
    let loggedFoods: typeof manualFoods = []
    if (loggedFoodIds.length > 0) {
      const { data, error: foodsError } = await supabase
        .from('foods')
        .select('*')
        .in('id', loggedFoodIds)

      if (foodsError) throw mapPostgrestError(foodsError, { fallbackMessage: 'Failed to load food library.' })
      loggedFoods = data || []
    }

    // 4. Merge and sort by name
    const allFoods = [...(manualFoods || []), ...loggedFoods]
    allFoods.sort((a, b) => a.name.localeCompare(b.name))

    return ok(allFoods)
  })
}
