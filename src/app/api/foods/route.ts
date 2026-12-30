import { resolveUser } from '@/lib/auth/resolve-user'
import { ValidationError, mapPostgrestError, parseJsonObject } from '@/lib/api/errors'
import { withIdempotency } from '@/lib/api/idempotency'
import { handleApiError } from '@/lib/api/response'
import type { Database } from '@/lib/supabase'

type FoodInsert = Database['public']['Tables']['foods']['Insert']

function toNumber(v: unknown, fallback = 0): number {
  return typeof v === 'number' && Number.isFinite(v) ? v : fallback
}

function toOptionalNumber(v: unknown): number | null {
  return typeof v === 'number' && Number.isFinite(v) ? v : null
}

function toOptionalString(v: unknown): string | null {
  return typeof v === 'string' && v.trim() ? v.trim() : null
}

export async function POST(request: Request) {
  try {
    const { userId, supabase } = await resolveUser(request)
    const body = await parseJsonObject(request)

    const name = typeof body.name === 'string' ? body.name.trim() : ''
    const servingSize = typeof body.serving_size === 'string' ? body.serving_size.trim() : ''
    if (!name || !servingSize) {
      throw new ValidationError('Name and serving size are required.')
    }

    const row: FoodInsert = {
      name,
      brand: toOptionalString(body.brand),
      serving_size: servingSize,
      calories: toNumber(body.calories),
      protein: toNumber(body.protein),
      carbs: toNumber(body.carbs),
      fat: toNumber(body.fat),
      barcode: toOptionalString(body.barcode),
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
      category: typeof body.category === 'string' && body.category ? body.category : 'food',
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
      source: 'manual',
      user_id: userId,
    }

    return await withIdempotency(request, userId, 'POST:/api/foods', row, async () => {
      const { data, error: dbError } = await supabase
        .from('foods')
        .insert(row)
        .select()
        .single()

      if (dbError) {
        throw mapPostgrestError(dbError, {
          conflictMessage: 'A food with this barcode already exists.',
          fallbackMessage: 'Unable to save food right now. Please try again.',
        })
      }
      return { data, status: 201 }
    })
  } catch (err) {
    return handleApiError(err, 'Unable to save food right now. Please try again.')
  }
}
