import { resolveUser } from '@/lib/auth/resolve-user'
import {
  NotFoundError,
  ValidationError,
  mapPostgrestError,
  parseJsonObject,
} from '@/lib/api/errors'
import { handleApiError, ok } from '@/lib/api/response'
import type { Database } from '@/lib/supabase'

type FoodUpdate = Database['public']['Tables']['foods']['Update']

function toOptionalNumber(v: unknown): number | null {
  return typeof v === 'number' && Number.isFinite(v) ? v : null
}

function toOptionalString(v: unknown): string | null {
  return typeof v === 'string' && v.trim() ? v.trim() : null
}

export async function GET(
  request: Request,
  { params }: { params: Promise<{ id: string }> },
) {
  try {
    const { supabase } = await resolveUser(request)
    const { id } = await params

    const { data, error: dbError } = await supabase
      .from('foods')
      .select('*')
      .eq('id', id)
      .maybeSingle()

    if (dbError) {
      throw mapPostgrestError(dbError, {
        notFoundMessage: 'Food not found.',
        fallbackMessage: 'Unable to load food right now.',
      })
    }
    if (!data) {
      throw new NotFoundError('Food not found.')
    }
    return ok(data)
  } catch (err) {
    return handleApiError(err)
  }
}

export async function PUT(
  request: Request,
  { params }: { params: Promise<{ id: string }> },
) {
  try {
    const { supabase } = await resolveUser(request)
    const { id } = await params
    const body = await parseJsonObject(request)

    const name = typeof body.name === 'string' ? body.name.trim() : ''
    const servingSize = typeof body.serving_size === 'string' ? body.serving_size.trim() : ''
    if (!name || !servingSize) {
      throw new ValidationError('Name and serving size are required.')
    }

    const updates: FoodUpdate = {
      name,
      brand: toOptionalString(body.brand),
      serving_size: servingSize,
      barcode: toOptionalString(body.barcode),
      calories: typeof body.calories === 'number' && Number.isFinite(body.calories) ? body.calories : 0,
      protein: typeof body.protein === 'number' && Number.isFinite(body.protein) ? body.protein : 0,
      carbs: typeof body.carbs === 'number' && Number.isFinite(body.carbs) ? body.carbs : 0,
      fat: typeof body.fat === 'number' && Number.isFinite(body.fat) ? body.fat : 0,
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
    }

    const { data, error: dbError } = await supabase
      .from('foods')
      .update(updates)
      .eq('id', id)
      .select()
      .maybeSingle()

    if (dbError) {
      throw mapPostgrestError(dbError, {
        notFoundMessage: 'Food not found.',
        conflictMessage: 'A food with this barcode already exists.',
        fallbackMessage: 'Unable to update food right now. Please try again.',
      })
    }
    if (!data) {
      throw new NotFoundError('Food not found.')
    }
    return ok(data)
  } catch (err) {
    return handleApiError(err, 'Unable to update food right now. Please try again.')
  }
}

export async function DELETE(
  request: Request,
  { params }: { params: Promise<{ id: string }> },
) {
  try {
    const { supabase } = await resolveUser(request)
    const { id } = await params

    const { error: dbError } = await supabase.from('foods').delete().eq('id', id)

    if (dbError) {
      throw mapPostgrestError(dbError, {
        notFoundMessage: 'Food not found.',
        fallbackMessage: 'Unable to delete food right now. Please try again.',
      })
    }
    return ok({ success: true })
  } catch (err) {
    return handleApiError(err, 'Unable to delete food right now. Please try again.')
  }
}
