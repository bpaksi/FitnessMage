import { ok, error } from '@/lib/api/response'
import { withUser } from '@/lib/api/route-helpers'
import { usdaSearchLimiter } from '@/lib/api/rate-limit'
import { searchUSDA, transformUSDAFood } from '@/lib/external/usda'
import { toFoodPreview } from '@/lib/foods/preview-token'
import { searchTermSchema, toCatalogFood, validationMessage } from '@/lib/foods/schema'
import { mapPostgrestError } from '@/lib/api/errors'

/** Set on results when the external database could not be consulted. */
const PROVIDER_STATUS_HEADER = 'X-Food-Provider-Status'

export async function GET(request: Request) {
  return withUser(request, async ({ userId, supabase }) => {
    const { searchParams } = new URL(request.url)
    const term = searchTermSchema.safeParse(searchParams.get('q') ?? '')
    if (!term.success) return error(validationMessage(term.error))
    const q = term.data

    if (q.length < 2) return ok([])

    const apiKey = process.env.USDA_API_KEY

    // Check rate limit before firing USDA request
    const canCallUSDA = apiKey ? await usdaSearchLimiter(userId) : null

    const [localResult, usdaResult] = await Promise.all([
      supabase.rpc('search_foods', { search_term: q }),
      apiKey && canCallUSDA?.success
        ? searchUSDA(q, apiKey).catch(() => null)
        : Promise.resolve(null),
    ])

    if (localResult.error) {
      throw mapPostgrestError(localResult.error, {
        fallbackMessage: 'Unable to search foods right now. Please try again.',
      })
    }
    const localFoods = localResult.data ?? []

    // null = not configured, rate limited, or the request failed
    if (usdaResult === null) {
      if (localFoods.length === 0) {
        return error(
          'No saved foods match, and the food database is unavailable. Try again later.',
          503,
        )
      }
      const response = ok(localFoods)
      response.headers.set(PROVIDER_STATUS_HEADER, 'unavailable')
      return response
    }

    // Deduplicate: skip USDA foods already in local results
    const keyOf = (f: { name: string; brand?: string | null }) =>
      `${f.name.toLowerCase()}|${(f.brand ?? '').toLowerCase()}`
    const localKeys = new Set(localFoods.map(keyOf))

    const usdaFoods = usdaResult
      .map((f) => {
        const transformed = transformUSDAFood(f)
        return transformed ? toCatalogFood(transformed) : null
      })
      .filter((f): f is NonNullable<typeof f> => f !== null && !localKeys.has(keyOf(f)))
      .slice(0, Math.max(0, 25 - localFoods.length))

    // Merge: local first (real ids), then previews (saved only when logged)
    return ok([...localFoods, ...(await Promise.all(usdaFoods.map((f) => toFoodPreview(f, 'shared'))))])
  })
}
