import { resolveUser } from '@/lib/auth/resolve-user'
import { createAdminClient } from '@/lib/supabase/admin'
import {
  NotFoundError,
  RateLimitError,
  ValidationError,
  mapPostgrestError,
  parseJsonObject,
} from '@/lib/api/errors'
import { handleApiError, ok } from '@/lib/api/response'
import { barcodeLimiter } from '@/lib/api/rate-limit'
import { searchUSDA, transformUSDAFood } from '@/lib/external/usda'
import { searchDSLD, fetchDSLDLabel, transformDSLDFood, pickBestDSLDMatch } from '@/lib/external/dsld'
import type { Database } from '@/lib/supabase'

type FoodInsert = Database['public']['Tables']['foods']['Insert']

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

const MICRO_FIELDS = [
  'fiber', 'sugar', 'sodium', 'saturated_fat', 'trans_fat', 'cholesterol',
  'potassium', 'vitamin_d', 'calcium', 'iron', 'vitamin_a', 'vitamin_c',
  'vitamin_e', 'vitamin_k', 'thiamin', 'riboflavin', 'niacin', 'vitamin_b6',
  'folate', 'vitamin_b12', 'choline', 'retinol', 'magnesium', 'phosphorus',
  'zinc', 'copper', 'selenium', 'manganese', 'monounsaturated_fat',
  'polyunsaturated_fat', 'caffeine', 'alcohol', 'water_content',
]

function round1(n: number): number {
  return Math.round(n * 10) / 10
}

function toNumber(v: unknown, fallback = 0): number {
  return typeof v === 'number' && Number.isFinite(v) ? v : fallback
}

function toOptionalNumber(v: unknown): number | null {
  return typeof v === 'number' && Number.isFinite(v) ? v : null
}

function toOptionalString(v: unknown): string | null {
  return typeof v === 'string' && v.trim() ? v.trim() : null
}

const ALLOWED_EXTERNAL_SOURCES = new Set(['openfoodfacts', 'usda', 'dsld'])

function buildSharedExternalFoodPayload(body: Record<string, unknown>): FoodInsert {
  const name = typeof body.name === 'string' ? body.name.trim() : ''
  if (!name) {
    throw new ValidationError('Name is required.')
  }

  const rawSource = typeof body.source === 'string' ? body.source : 'openfoodfacts'
  const source = ALLOWED_EXTERNAL_SOURCES.has(rawSource) ? rawSource : 'openfoodfacts'

  return {
    name,
    brand: toOptionalString(body.brand),
    serving_size: toOptionalString(body.serving_size) ?? '1 serving',
    serving_size_grams: toOptionalNumber(body.serving_size_grams),
    barcode: toOptionalString(body.barcode),
    calories: toNumber(body.calories),
    protein: toNumber(body.protein),
    carbs: toNumber(body.carbs),
    fat: toNumber(body.fat),
    fiber: toOptionalNumber(body.fiber),
    sugar: toOptionalNumber(body.sugar),
    sodium: toOptionalNumber(body.sodium),
    saturated_fat: toOptionalNumber(body.saturated_fat),
    trans_fat: toOptionalNumber(body.trans_fat),
    cholesterol: toOptionalNumber(body.cholesterol),
    potassium: toOptionalNumber(body.potassium),
    vitamin_d: toOptionalNumber(body.vitamin_d),
    calcium: toOptionalNumber(body.calcium),
    iron: toOptionalNumber(body.iron),
    category: body.category === 'supplement' ? 'supplement' : 'food',
    vitamin_a: toOptionalNumber(body.vitamin_a),
    vitamin_c: toOptionalNumber(body.vitamin_c),
    vitamin_e: toOptionalNumber(body.vitamin_e),
    vitamin_k: toOptionalNumber(body.vitamin_k),
    thiamin: toOptionalNumber(body.thiamin),
    riboflavin: toOptionalNumber(body.riboflavin),
    niacin: toOptionalNumber(body.niacin),
    vitamin_b6: toOptionalNumber(body.vitamin_b6),
    folate: toOptionalNumber(body.folate),
    vitamin_b12: toOptionalNumber(body.vitamin_b12),
    choline: toOptionalNumber(body.choline),
    retinol: toOptionalNumber(body.retinol),
    magnesium: toOptionalNumber(body.magnesium),
    phosphorus: toOptionalNumber(body.phosphorus),
    zinc: toOptionalNumber(body.zinc),
    copper: toOptionalNumber(body.copper),
    selenium: toOptionalNumber(body.selenium),
    manganese: toOptionalNumber(body.manganese),
    monounsaturated_fat: toOptionalNumber(body.monounsaturated_fat),
    polyunsaturated_fat: toOptionalNumber(body.polyunsaturated_fat),
    caffeine: toOptionalNumber(body.caffeine),
    alcohol: toOptionalNumber(body.alcohol),
    water_content: toOptionalNumber(body.water_content),
    source,
    user_id: null,
  }
}

/** All macros are 0 and every micronutrient is null — data source had nothing */
function isFoodDataEmpty(food: Record<string, unknown>): boolean {
  if (food.calories !== 0 || food.protein !== 0 || food.carbs !== 0 || food.fat !== 0) {
    return false
  }
  return MICRO_FIELDS.every((f) => food[f] == null)
}

/** Food keywords that override supplement classification from OFF categories */
const FOOD_KEYWORDS = ['shake', 'drink', 'beverage', 'bar', 'ready to drink', 'rtd', 'smoothie', 'juice']

function detectSupplement(categories?: string): boolean {
  if (!categories) return false
  const lower = categories.toLowerCase()
  if (!lower.includes('supplement') && !lower.includes('vitamin')) return false
  // Protein shakes, drinks, bars etc. are food even if OFF flags them as supplements
  return !FOOD_KEYWORDS.some((kw) => lower.includes(kw))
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
  try {
    const { userId, supabase } = await resolveUser(request)
    const { searchParams } = new URL(request.url)
    const code = searchParams.get('code')

    if (!code) throw new ValidationError('Barcode is required.')

    const rateResult = await barcodeLimiter(userId)
    if (!rateResult.success) {
      throw new RateLimitError('Too many barcode lookups. Please wait a moment and try again.')
    }

    // Check local DB first (user client sees own + shared foods via RLS)
    const { data: existingRows, error: existingError } = await supabase
      .from('foods')
      .select('*')
      .eq('barcode', code)
      .order('created_at', { ascending: true })
      .order('id', { ascending: true })
      .limit(1)

    if (existingError) {
      throw mapPostgrestError(existingError, {
        fallbackMessage: 'Unable to look up barcode right now. Please try again.',
      })
    }

    const existing = existingRows?.[0] ?? null
    // Return cached food only if it has real nutritional data
    if (existing && !isFoodDataEmpty(existing)) return ok(existing)

    // Try OpenFoodFacts
    let offProduct: Record<string, unknown> | null = null
    try {
      const offRes = await fetch(
        `https://world.openfoodfacts.org/api/v0/product/${code}.json`,
      )
      if (offRes.ok) {
        const offData = await offRes.json()
        if (offData.status === 1) offProduct = offData.product
      }
    } catch {
      // OFF lookup failed — continue to USDA
    }

    const nutriments = (offProduct?.nutriments ?? {}) as Record<string, unknown>
    const supplement = detectSupplement(offProduct?.categories as string | undefined)
    const offFood = offProduct ? buildOFFFood(code, offProduct, nutriments, supplement) : null
    const offEmpty = offFood ? isFoodDataEmpty(offFood) : true

    // Try DSLD for supplements (accurate label data)
    let dsldFood: ReturnType<typeof transformDSLDFood> | null = null
    let dsldCandidates: Awaited<ReturnType<typeof searchDSLD>> | null = null
    let dsldExact = false
    const forcedDsldId = searchParams.get('dsld_id')

    if (supplement && offProduct) {
      try {
        const productName = offProduct.product_name as string
        const brand = offProduct.brands as string | undefined

        if (forcedDsldId) {
          // User selected a specific DSLD candidate
          const label = await fetchDSLDLabel(forcedDsldId)
          if (label) {
            dsldFood = transformDSLDFood(label)
            dsldExact = true
          }
        } else {
          const results = await searchDSLD(productName, brand)
          const { match, exact } = pickBestDSLDMatch(results, productName)
          dsldExact = exact
          if (match) {
            if (exact) {
              const label = await fetchDSLDLabel(match.id)
              if (label) dsldFood = transformDSLDFood(label)
            } else {
              // No exact match — return candidates for user selection
              dsldCandidates = results
            }
          }
        }
      } catch {
        // DSLD lookup failed — fall through to USDA
      }
    }

    // If we have candidates but no exact match, return them for user selection
    if (dsldCandidates && !dsldExact && !forcedDsldId) {
      const now = new Date().toISOString()
      return ok({
        needs_dsld_selection: true,
        barcode: code,
        off_name: (offProduct?.product_name as string) || null,
        off_brand: (offProduct?.brands as string) || null,
        dsld_candidates: dsldCandidates,
        id: '', created_at: now, updated_at: now,
      })
    }

    // Fall back to USDA when OFF has no nutritional data and DSLD didn't match
    let usdaFood: ReturnType<typeof transformUSDAFood> = null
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
        for (const r of results) {
          const t = transformUSDAFood(r, { allowEmptyMacros: supplement })
          if (t) {
            usdaFood = t
            break
          }
        }
      } catch {
        // USDA lookup failed — continue with OFF data
      }
    }

    // Pick best available data
    let foodData: FoodInsert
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
      throw new NotFoundError('Product not found.')
    }

    // Don't return regular foods with no nutrition data — let user enter manually.
    // Supplements are still useful for their identity (name/brand/barcode) even
    // when micronutrient mapping yields no data.
    if (!supplement && isFoodDataEmpty(foodData as Record<string, unknown>)) {
      throw new NotFoundError('Product not found.')
    }

    // Return preview without saving — food is persisted only when user logs it
    const now = new Date().toISOString()
    return ok({ ...foodData, id: '', created_at: now, updated_at: now })
  } catch (err) {
    return handleApiError(err, 'Unable to look up barcode right now. Please try again.')
  }
}

/** Persist an external shared food (barcode or search) when the user logs it */
export async function POST(request: Request) {
  try {
    const { userId } = await resolveUser(request)
    const body = await parseJsonObject(request)
    const foodFields = buildSharedExternalFoodPayload(body)

    const admin = createAdminClient()

    const findSharedByNameBrandSource = async () => {
      const query = admin
        .from('foods')
        .select('*')
        .eq('name', foodFields.name)
        .eq('source', foodFields.source!)
        .is('user_id', null)

      if (foodFields.brand) query.eq('brand', foodFields.brand)
      else query.is('brand', null)

      const { data: existingRows, error: existingError } = await query
        .order('created_at', { ascending: true })
        .order('id', { ascending: true })
        .limit(1)

      if (existingError) {
        throw mapPostgrestError(existingError, {
          fallbackMessage: 'Unable to save food right now. Please try again.',
        })
      }
      return existingRows?.[0] ?? null
    }

    // Dedup by barcode if present:
    // 1. Check shared catalog (user_id IS NULL)
    // 2. Check caller's own private row (user_id = userId) — never read/return another user's private row
    if (foodFields.barcode) {
      const { data: sharedRows, error: sharedError } = await admin
        .from('foods')
        .select('*')
        .eq('barcode', foodFields.barcode)
        .is('user_id', null)
        .order('created_at', { ascending: true })
        .order('id', { ascending: true })
        .limit(1)

      if (sharedError) {
        throw mapPostgrestError(sharedError, {
          fallbackMessage: 'Unable to save food right now. Please try again.',
        })
      }

      const sharedExisting = sharedRows?.[0] ?? null
      if (sharedExisting && !isFoodDataEmpty(sharedExisting)) {
        return ok(sharedExisting)
      }

      if (sharedExisting) {
        const { data: updated, error: updateError } = await admin
          .from('foods')
          .update(foodFields)
          .eq('id', sharedExisting.id)
          .is('user_id', null)
          .select()
          .single()
        if (updateError) {
          throw mapPostgrestError(updateError, {
            fallbackMessage: 'Unable to save food right now. Please try again.',
          })
        }
        return ok(updated)
      }

      // Check caller's own private row holding this barcode
      const { data: ownRows, error: ownError } = await admin
        .from('foods')
        .select('*')
        .eq('barcode', foodFields.barcode)
        .eq('user_id', userId)
        .order('created_at', { ascending: true })
        .order('id', { ascending: true })
        .limit(1)

      if (ownError) {
        throw mapPostgrestError(ownError, {
          fallbackMessage: 'Unable to save food right now. Please try again.',
        })
      }

      const ownExisting = ownRows?.[0] ?? null
      if (ownExisting && !isFoodDataEmpty(ownExisting)) {
        return ok(ownExisting)
      }

      if (ownExisting) {
        const { data: updatedOwn, error: updateOwnError } = await admin
          .from('foods')
          .update({ ...foodFields, user_id: userId })
          .eq('id', ownExisting.id)
          .eq('user_id', userId)
          .select()
          .single()
        if (updateOwnError) {
          throw mapPostgrestError(updateOwnError, {
            fallbackMessage: 'Unable to save food right now. Please try again.',
          })
        }
        return ok(updatedOwn)
      }
    }

    // Dedup by name+brand+source for non-barcode shared foods
    if (!foodFields.barcode && foodFields.source) {
      const existing = await findSharedByNameBrandSource()
      if (existing) return ok(existing)
    }

    const { data: newFood, error: insertError } = await admin
      .from('foods')
      .insert(foodFields)
      .select()
      .single()

    if (insertError) {
      // Handle global UNIQUE(barcode) collisions without exposing another user's private row:
      // - If a concurrent request just created the shared row, return it.
      // - If another user's private row holds the barcode, reuse or insert a shared
      //   copy with barcode: null so the caller is never permanently blocked with 409.
      if (insertError.code === '23505' && foodFields.barcode) {
        const { data: raceShared } = await admin
          .from('foods')
          .select('*')
          .eq('barcode', foodFields.barcode)
          .is('user_id', null)
          .order('created_at', { ascending: true })
          .order('id', { ascending: true })
          .limit(1)

        if (raceShared?.[0]) {
          return ok(raceShared[0])
        }

        const existingByMeta = await findSharedByNameBrandSource()
        if (existingByMeta) {
          return ok(existingByMeta)
        }

        const { data: fallbackFood, error: fallbackError } = await admin
          .from('foods')
          .insert({ ...foodFields, barcode: null })
          .select()
          .single()

        if (fallbackError) {
          throw mapPostgrestError(fallbackError, {
            fallbackMessage: 'Unable to save food right now. Please try again.',
          })
        }
        return ok(fallbackFood, 201)
      }

      throw mapPostgrestError(insertError, {
        conflictMessage: 'This food already exists.',
        fallbackMessage: 'Unable to save food right now. Please try again.',
      })
    }
    return ok(newFood, 201)
  } catch (err) {
    return handleApiError(err, 'Unable to save food right now. Please try again.')
  }
}
