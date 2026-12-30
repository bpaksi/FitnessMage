import { ok, error } from '@/lib/api/response'
import { parseBody, withUser } from '@/lib/api/route-helpers'
import { barcodeLimiter } from '@/lib/api/rate-limit'
import { searchUSDA, transformUSDAFood } from '@/lib/external/usda'
import { searchDSLD, fetchDSLDLabel, transformDSLDFood, pickBestDSLDMatch } from '@/lib/external/dsld'
import { toFoodPreview, verifyFoodPreview } from '@/lib/foods/preview-token'
import { saveSharedCatalogFood } from '@/lib/foods/shared-catalog'
import {
  barcodeSchema,
  dsldIdSchema,
  MACRO_FIELDS,
  MICRO_FIELDS,
  isFoodDataEmpty,
  savedBarcodeSchema,
  savePreviewSchema,
  toCatalogFood,
  validationMessage,
} from '@/lib/foods/schema'
import { mapPostgrestError } from '@/lib/api/errors'

/** OpenFoodFacts nutriment key → DB column */
const OFF_NUTRIENT_MAP: Record<string, string> = {
  'saturated-fat_100g': 'saturated_fat',
  'trans-fat_100g': 'trans_fat',
  'cholesterol_100g': 'cholesterol',
  'monounsaturated-fat_100g': 'monounsaturated_fat',
  'polyunsaturated-fat_100g': 'polyunsaturated_fat',
  'potassium_100g': 'potassium',
  'calcium_100g': 'calcium',
  'iron_100g': 'iron',
  'magnesium_100g': 'magnesium',
  'phosphorus_100g': 'phosphorus',
  'zinc_100g': 'zinc',
  'copper_100g': 'copper',
  'selenium_100g': 'selenium',
  'manganese_100g': 'manganese',
  'vitamin-a_100g': 'vitamin_a',
  'vitamin-c_100g': 'vitamin_c',
  'vitamin-d_100g': 'vitamin_d',
  'vitamin-e_100g': 'vitamin_e',
  'vitamin-k_100g': 'vitamin_k',
  'thiamin_100g': 'thiamin',
  'riboflavin_100g': 'riboflavin',
  'niacin_100g': 'niacin',
  'vitamin-b6_100g': 'vitamin_b6',
  'folates_100g': 'folate',
  'vitamin-b12_100g': 'vitamin_b12',
  'choline_100g': 'choline',
  'retinol_100g': 'retinol',
  'caffeine_100g': 'caffeine',
  'alcohol_100g': 'alcohol',
}

function round1(n: number): number {
  return Math.round(n * 10) / 10
}

const PROVIDER_SOURCES = ['openfoodfacts', 'usda', 'dsld']

/** What a later lookup may fill in; the name, brand and barcode stay the user's. */
const REFILL_FIELDS = [
  'serving_size', 'serving_size_grams', ...MACRO_FIELDS, ...MICRO_FIELDS, 'source', 'category',
] as const

/** Food keywords that override supplement classification from OFF categories */
const FOOD_KEYWORDS = ['shake', 'drink', 'beverage', 'bar', 'ready to drink', 'rtd', 'smoothie', 'juice']

function detectSupplement(categories?: string): boolean {
  if (!categories) return false
  const lower = categories.toLowerCase()
  if (!lower.includes('supplement') && !lower.includes('vitamin')) return false
  // Protein shakes, drinks, bars etc. are food even if OFF flags them as supplements
  return !FOOD_KEYWORDS.some((kw) => lower.includes(kw))
}

/** UPC and EAN forms of one code differ only by leading zeros. */
function sameBarcode(gtin: string | undefined, code: string): boolean {
  const strip = (v: string) => v.replace(/^0+/, '')
  return !!gtin && strip(gtin) === strip(code)
}

/** Build a food row from OpenFoodFacts data including micronutrients.
 *  Prefers per-serving values when available so the numbers match the label. */
function buildOFFFood(
  code: string,
  product: Record<string, unknown>,
  nutriments: Record<string, unknown>,
  supplement: boolean,
) {
  const servingSize = (product.serving_size as string) || '100g'
  const hasServing = typeof nutriments['energy-kcal_serving'] === 'number'
  const useServing = hasServing && servingSize !== '100g'
  const sfx = useServing ? '_serving' : '_100g'

  const micros: Record<string, number> = {}
  for (const [offKey, dbField] of Object.entries(OFF_NUTRIENT_MAP)) {
    const key = useServing ? offKey.replace('_100g', '_serving') : offKey
    const val = nutriments[key]
    if (typeof val === 'number' && val > 0) {
      micros[dbField] = round1(val)
    }
  }

  return {
    barcode: code,
    name: (product.product_name as string) || 'Unknown Product',
    brand: (product.brands as string) || null,
    serving_size: useServing ? servingSize : '100g',
    serving_size_grams: useServing
      ? (typeof product.serving_quantity === 'number'
          ? product.serving_quantity
          : null)
      : 100,
    calories: Math.round((nutriments[`energy-kcal${sfx}`] as number) || 0),
    protein: round1((nutriments[`proteins${sfx}`] as number) || 0),
    carbs: round1((nutriments[`carbohydrates${sfx}`] as number) || 0),
    fat: round1((nutriments[`fat${sfx}`] as number) || 0),
    fiber: nutriments[`fiber${sfx}`] ? round1(nutriments[`fiber${sfx}`] as number) : null,
    sugar: nutriments[`sugars${sfx}`] ? round1(nutriments[`sugars${sfx}`] as number) : null,
    sodium: nutriments[`sodium${sfx}`]
      ? Math.round((nutriments[`sodium${sfx}`] as number) * 1000)
      : null,
    ...micros,
    source: 'openfoodfacts',
    category: supplement ? 'supplement' : 'food',
    user_id: null,
  }
}

export async function GET(request: Request) {
  return withUser(request, async ({ userId, supabase }) => {
    const { searchParams } = new URL(request.url)
    const rawCode = searchParams.get('code')

    if (!rawCode) return error('Barcode is required')
    const parsedCode = savedBarcodeSchema.safeParse(rawCode)
    if (!parsedCode.success) return error(validationMessage(parsedCode.error))
    const code = parsedCode.data

    const forcedDsldId = searchParams.get('dsld_id')
    if (forcedDsldId && !dsldIdSchema.safeParse(forcedDsldId).success) {
      return error('Invalid supplement id')
    }

    const rateResult = await barcodeLimiter(userId)
    if (!rateResult.success) return error('Too many requests', 429)

    // Check local DB first (user client sees own + shared foods via RLS)
    const { data: matches, error: dbError } = await supabase
      .from('foods')
      .select('*')
      .eq('barcode', code)
    if (dbError) {
      throw mapPostgrestError(dbError, {
        fallbackMessage: 'Unable to look up barcode right now. Please try again.',
      })
    }

    // The user's own food wins; a catalog row only counts if it has real data.
    // An own row that a provider left empty (an outage) is looked up again, but
    // never once the user has edited it: their zeros are real values.
    const own = matches?.find((food) => food.user_id === userId)
    const stale =
      own &&
      own.updated_at === own.created_at &&
      isFoodDataEmpty(own) &&
      PROVIDER_SOURCES.includes(own.source)
        ? own
        : undefined
    const cached = own ?? matches?.find((food) => !isFoodDataEmpty(food))
    if (cached && !stale) return ok(cached)

    // Saved foods may carry any code, but only retail codes go to providers
    if (!barcodeSchema.safeParse(code).success) {
      return stale ? ok(stale) : error('Product not found', 404)
    }

    // Set when a provider fails, so an outage is not reported as "not found"
    let providerFailed = false
    const notFound = () => {
      if (stale) return ok(stale)
      return providerFailed
        ? error('Food databases are unavailable. Try again later.', 503, 'PROVIDER_UNAVAILABLE')
        : error('Product not found', 404)
    }
    const supplementUnavailable = () =>
      error('Supplement database is unavailable. Try again later.', 503, 'PROVIDER_UNAVAILABLE')

    // Try OpenFoodFacts
    let offProduct: Record<string, unknown> | null = null
    try {
      const offRes = await fetch(
        `https://world.openfoodfacts.org/api/v0/product/${code}.json`,
        // A stalled provider must end as "unavailable", not hang the lookup
        { signal: AbortSignal.timeout(5000) },
      )
      if (offRes.ok) {
        const offData = await offRes.json()
        if (offData.status === 1) offProduct = offData.product
      } else if (offRes.status !== 404) {
        providerFailed = true
      }
    } catch {
      providerFailed = true // continue to USDA
    }

    const nutriments = (offProduct?.nutriments ?? {}) as Record<string, unknown>
    const supplement = detectSupplement(offProduct?.categories as string | undefined)
    const offFood = offProduct ? buildOFFFood(code, offProduct, nutriments, supplement) : null
    const offEmpty = offFood ? isFoodDataEmpty(offFood) : true

    // Try DSLD for supplements (accurate label data)
    let dsldFood: ReturnType<typeof transformDSLDFood> | null = null
    let dsldCandidates: Awaited<ReturnType<typeof searchDSLD>> | null = null

    if (supplement && offProduct) {
      try {
        const productName = offProduct.product_name as string
        const brand = offProduct.brands as string | undefined
        const results = await searchDSLD(productName, brand)
        const { match, exact } = pickBestDSLDMatch(results, productName)
        if (forcedDsldId) {
          // Only a candidate for this product can be chosen
          if (!results.some((c) => String(c.id) === forcedDsldId)) {
            return error('That supplement does not match this product')
          }
          const label = await fetchDSLDLabel(forcedDsldId)
          // Falling back to another source would not be what the user picked
          if (!label) return supplementUnavailable()
          dsldFood = transformDSLDFood(label)
        } else if (match) {
          // A label matched by name is confirmed by the user before it fills a
          // saved row; a new food shows it as a preview they can decline
          if (exact && !stale) {
            const label = await fetchDSLDLabel(match.id)
            if (label) dsldFood = transformDSLDFood(label)
            else providerFailed = true
          } else {
            // Return candidates for user selection
            dsldCandidates = results
          }
        }
      } catch {
        if (forcedDsldId) return supplementUnavailable()
        providerFailed = true // fall through to USDA
      }
    }

    // A chosen supplement is never swapped for food from another source
    if (forcedDsldId && !dsldFood) {
      return providerFailed
        ? supplementUnavailable()
        : error('That supplement does not match this product')
    }

    // If we have candidates but no exact match, return them for user selection
    if (dsldCandidates && !forcedDsldId) {
      const now = new Date().toISOString()
      return ok({
        needs_dsld_selection: true,
        barcode: code,
        off_name: (offProduct?.product_name as string) || null,
        off_brand: (offProduct?.brands as string) || null,
        dsld_candidates: dsldCandidates,
        // Lets the user keep what they saved if no candidate fits
        saved_food: stale ?? null,
        id: '', created_at: now, updated_at: now,
      })
    }

    // Fall back to USDA when OFF has no nutritional data and DSLD didn't match
    let usdaFood: ReturnType<typeof transformUSDAFood> = null
    // False when the USDA hit came from a name search or lists another barcode
    let usdaMatchesBarcode = false
    const apiKey = process.env.USDA_API_KEY
    if (offEmpty && !dsldFood && apiKey) {
      try {
        let results = await searchUSDA(code, apiKey)
        if (results.length === 0 && offProduct?.product_name) {
          results = await searchUSDA(offProduct.product_name as string, apiKey)
          // Prefer branded items — survey/research entries have unusable names
          results.sort((a, b) =>
            (a.dataType === 'Branded' ? 0 : 1) - (b.dataType === 'Branded' ? 0 : 1),
          )
        }
        // An entry listing the scanned barcode beats any other
        results.sort(
          (a, b) => Number(sameBarcode(b.gtinUpc, code)) - Number(sameBarcode(a.gtinUpc, code)),
        )
        for (const r of results) {
          const t = transformUSDAFood(r, { allowEmptyMacros: supplement })
          if (t) {
            usdaFood = t
            usdaMatchesBarcode = sameBarcode(r.gtinUpc, code)
            break
          }
        }
      } catch {
        providerFailed = true // continue with OFF data
      }
    }

    // Pick best available data
    let foodData: Record<string, unknown>
    if (dsldFood) {
      foodData = {
        ...dsldFood,
        barcode: code,
        // Prefer OFF product name/brand — consumer-friendly
        ...(offProduct?.product_name ? { name: offProduct.product_name as string } : {}),
        ...(offProduct?.brands ? { brand: offProduct.brands as string } : {}),
      }
    } else if (usdaFood) {
      foodData = {
        ...usdaFood,
        barcode: code,
        category: supplement ? 'supplement' : 'food',
        // Prefer OFF product name/brand — USDA descriptions can be
        // research titles or generic survey names for non-branded items
        ...(offProduct?.product_name ? { name: offProduct.product_name as string } : {}),
        ...(offProduct?.brands ? { brand: offProduct.brands as string } : {}),
      }
    } else if (offFood) {
      foodData = offFood
    } else {
      return notFound()
    }

    // Don't return regular foods with no nutrition data — let user enter manually.
    // Supplements are still useful for their identity (name/brand/barcode) even
    // when micronutrient mapping yields no data.
    const food = toCatalogFood(foodData)
    if (!food || (!supplement && isFoodDataEmpty(food))) return notFound()

    if (stale) {
      // A name search or a result degraded by an outage is a guess, which the
      // user would get no chance to decline
      const unreliable = providerFailed || (usdaFood !== null && !usdaMatchesBarcode)
      if (unreliable || isFoodDataEmpty(food)) return ok(stale)
      const values = food as Record<string, unknown>
      const update = supabase
        .from('foods')
        .update(Object.fromEntries(REFILL_FIELDS.map((f) => [f, values[f] ?? null])))
        .eq('id', stale.id)
        .eq('user_id', userId)
        // Still unedited at write time, so a change made meanwhile is kept
        .eq('updated_at', stale.updated_at!)
      const { data: filled, error: fillError } = await update.select().maybeSingle()
      if (fillError) {
        throw mapPostgrestError(fillError, {
          fallbackMessage: 'Unable to look up barcode right now. Please try again.',
        })
      }
      if (filled) return ok(filled)
      // Edited meanwhile: answer with what is stored now
      const { data: current } = await supabase.from('foods').select('*').eq('id', stale.id).maybeSingle()
      return ok(current ?? stale)
    }

    // Return preview without saving — food is persisted only when user logs it
    // The shared catalog only takes data a provider ties to this barcode. Labels
    // matched by name, and results degraded by an outage, stay with the user.
    const guessed = dsldFood !== null || (usdaFood !== null && !usdaMatchesBarcode)
    return ok(await toFoodPreview(food, guessed || providerFailed ? 'personal' : 'shared'))
  })
}

/** Persist an external food (barcode or search) when the user logs it */
export async function POST(request: Request) {
  return withUser(request, async ({ userId, supabase }) => {
    const body = await parseBody(request, savePreviewSchema)

    // Only the signed server copy is written; client-sent values are ignored
    const preview = await verifyFoodPreview(body.catalog_token)
    if (!preview) return error('This food preview has expired. Search or scan again.', 400)
    const { food, scope } = preview

    if (scope === 'shared') {
      const saved = await saveSharedCatalogFood(food)
      return ok(saved.food, saved.created ? 201 : 200)
    }

    const { data, error: dbError } = await supabase
      .from('foods')
      .insert({ ...food, user_id: userId })
      .select()
      .single()
    if (!dbError) return ok(data, 201)

    // They already have a food for this barcode: keep it
    if (dbError.code === '23505' && food.barcode) {
      const { data: own, error: ownError } = await supabase
        .from('foods')
        .select('*')
        .eq('barcode', food.barcode)
        .eq('user_id', userId)
        .maybeSingle()
      if (ownError) {
        throw mapPostgrestError(ownError, {
          fallbackMessage: 'Unable to save food right now. Please try again.',
        })
      }
      if (own) return ok(own)
    }
    throw mapPostgrestError(dbError, {
      fallbackMessage: 'Unable to save food right now. Please try again.',
    })
  })
}
