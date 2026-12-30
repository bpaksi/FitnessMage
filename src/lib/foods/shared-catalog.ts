import { createAdminClient } from '@/lib/supabase/admin'
import { isFoodDataEmpty, type CatalogFood } from './schema'

/**
 * The only write path into the shared catalog (`user_id IS NULL`). It uses the
 * service role, so callers must pass server-authored data (a verified preview),
 * never a request body. Every query is pinned to shared rows: a user's private
 * food is never read or changed here.
 */
export async function saveSharedCatalogFood(food: CatalogFood) {
  const admin = createAdminClient()

  async function findExisting() {
    let query = admin.from('foods').select('*').is('user_id', null)
    if (food.barcode) {
      query = query.eq('barcode', food.barcode)
    } else {
      query = query.eq('name', food.name).eq('source', food.source)
      query = food.brand ? query.eq('brand', food.brand) : query.is('brand', null)
    }
    const { data, error } = await query.limit(1).maybeSingle()
    if (error) throw new Error(error.message)
    return data
  }

  const existing = await findExisting()

  if (existing) {
    // A row with real data is left alone; only an empty barcode cache is filled.
    if (!food.barcode || !isFoodDataEmpty(existing)) return { food: existing, created: false }

    const { data, error } = await admin
      .from('foods')
      .update(food)
      .eq('id', existing.id)
      .is('user_id', null)
      .select()
      .single()
    if (error) throw new Error(error.message)
    return { food: data, created: false }
  }

  const { data, error } = await admin
    .from('foods')
    .insert({ ...food, user_id: null })
    .select()
    .single()

  if (error) {
    // Another request saved the same barcode between the read and the insert.
    const raced = error.code === '23505' ? await findExisting() : null
    if (raced) return { food: raced, created: false }
    throw new Error(error.message)
  }
  return { food: data, created: true }
}
