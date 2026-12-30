import { ok, error } from '@/lib/api/response'
import { withUser } from '@/lib/api/route-helpers'

export async function GET(request: Request) {
  return withUser(request, async ({ userId, supabase }) => {
    const { searchParams } = new URL(request.url)
    const requested = Number.parseInt(searchParams.get('limit') ?? '', 10)
    const limit = requested > 0 ? Math.min(requested, 50) : 15

    // Get recently logged food IDs, deduplicated
    const { data: recentLogs, error: logError } = await supabase
      .from('daily_log')
      .select('food_id, logged_at')
      .eq('user_id', userId)
      .not('food_id', 'is', null)
      .order('logged_at', { ascending: false })
      .limit(50)

    if (logError) return error('Failed to load recent foods', 500)

    // Deduplicate food IDs while preserving order
    const seen = new Set<string>()
    const foodIds: string[] = []
    for (const log of recentLogs || []) {
      if (log.food_id && !seen.has(log.food_id)) {
        seen.add(log.food_id)
        foodIds.push(log.food_id)
        if (foodIds.length >= limit) break
      }
    }

    if (foodIds.length === 0) return ok([])

    const { data: foods, error: foodError } = await supabase
      .from('foods')
      .select('*')
      .in('id', foodIds)

    if (foodError) return error('Failed to load recent foods', 500)

    // Sort by original order
    const foodMap = new Map(foods?.map((f) => [f.id, f]) || [])
    const ordered = foodIds.map((id) => foodMap.get(id)).filter(Boolean)

    return ok(ordered)
  })
}
