import { resolveUser } from '@/lib/auth/resolve-user'
import {
  NotFoundError,
  ValidationError,
  mapPostgrestError,
  parseJsonObject,
} from '@/lib/api/errors'
import { handleApiError, ok } from '@/lib/api/response'
import { ensureUserFood } from '@/lib/utils/ensure-user-food'
import type { Food } from '@/lib/types/food'

export async function GET(request: Request) {
  try {
    const { userId, supabase } = await resolveUser(request)

    const { data, error: dbError } = await supabase
      .from('food_favorites')
      .select('food_id, foods(*)')
      .eq('user_id', userId)
      .order('created_at', { ascending: false })

    if (dbError) {
      throw mapPostgrestError(dbError, {
        fallbackMessage: 'Unable to load favorites right now.',
      })
    }

    // Deduplicate by name+serving_size+brand, preferring user-owned foods
    const seen = new Map<string, { food: Record<string, unknown>; hasOwner: boolean }>()
    for (const f of data || []) {
      const food = f.foods as Record<string, unknown>
      if (!food) continue
      const key = `${food.name}|${food.serving_size}|${food.brand || ''}`
      const isOwned = food.user_id !== null
      const existing = seen.get(key)
      if (!existing || (isOwned && !existing.hasOwner)) {
        seen.set(key, { food, hasOwner: isOwned })
      }
    }

    const foods = [...seen.values()].map((v) => ({ ...v.food, is_favorite: true }))
    return ok(foods)
  } catch (err) {
    return handleApiError(err)
  }
}

export async function POST(request: Request) {
  try {
    const { userId, supabase } = await resolveUser(request)
    const body = await parseJsonObject(request)
    const foodId = typeof body.food_id === 'string' ? body.food_id.trim() : ''

    if (!foodId) {
      throw new ValidationError('food_id is required.')
    }

    // Look up the food and ensure we favorite the user-owned copy
    const { data: food, error: foodError } = await supabase
      .from('foods')
      .select('*')
      .eq('id', foodId)
      .maybeSingle()

    if (foodError) {
      throw mapPostgrestError(foodError, {
        notFoundMessage: 'Food not found.',
        fallbackMessage: 'Unable to update favorites right now.',
      })
    }
    if (!food) {
      throw new NotFoundError('Food not found.')
    }

    const ownedFoodId = await ensureUserFood(supabase, food as unknown as Food, userId)

    const { error: dbError } = await supabase
      .from('food_favorites')
      .insert({ user_id: userId, food_id: ownedFoodId })

    if (dbError) {
      if (dbError.code === '23505') return ok({ already_exists: true })
      throw mapPostgrestError(dbError, {
        fallbackMessage: 'Unable to add favorite right now.',
      })
    }
    return ok({ added: true }, 201)
  } catch (err) {
    return handleApiError(err)
  }
}

export async function DELETE(request: Request) {
  try {
    const { userId, supabase } = await resolveUser(request)
    const body = await parseJsonObject(request)
    const foodId = typeof body.food_id === 'string' ? body.food_id.trim() : ''

    if (!foodId) {
      throw new ValidationError('food_id is required.')
    }

    // Look up the food to find duplicates (system + user-owned copies)
    const { data: food, error: foodError } = await supabase
      .from('foods')
      .select('name, serving_size, brand')
      .eq('id', foodId)
      .maybeSingle<{ name: string; serving_size: string | null; brand: string | null }>()

    if (foodError) {
      throw mapPostgrestError(foodError, {
        fallbackMessage: 'Unable to update favorites right now.',
      })
    }

    if (food) {
      // Find all food IDs with the same name+serving_size+brand
      const query = supabase
        .from('foods')
        .select('id')
        .eq('name', food.name)

      if (food.serving_size) {
        query.eq('serving_size', food.serving_size)
      } else {
        query.is('serving_size', null)
      }

      if (food.brand) {
        query.eq('brand', food.brand)
      } else {
        query.is('brand', null)
      }

      const { data: matchingFoods, error: matchError } = await query
      if (matchError) {
        throw mapPostgrestError(matchError, {
          fallbackMessage: 'Unable to update favorites right now.',
        })
      }
      const foodIds = matchingFoods?.map((f) => f.id) || [foodId]

      const { error: dbError } = await supabase
        .from('food_favorites')
        .delete()
        .eq('user_id', userId)
        .in('food_id', foodIds)

      if (dbError) {
        throw mapPostgrestError(dbError, {
          fallbackMessage: 'Unable to remove favorite right now.',
        })
      }
    } else {
      // Fallback: delete by exact food_id
      const { error: dbError } = await supabase
        .from('food_favorites')
        .delete()
        .eq('user_id', userId)
        .eq('food_id', foodId)

      if (dbError) {
        throw mapPostgrestError(dbError, {
          fallbackMessage: 'Unable to remove favorite right now.',
        })
      }
    }

    return ok({ removed: true })
  } catch (err) {
    return handleApiError(err)
  }
}
