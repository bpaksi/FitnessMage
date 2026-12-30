import { createAdminClient } from '@/lib/supabase/admin'
import { mapPostgrestError } from '@/lib/api/errors'
import { MACRO_FIELDS, MICRO_FIELDS, isFoodDataEmpty, type CatalogFood } from './schema'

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
    if (error) throw mapPostgrestError(error)
    return data
  }

  const existing = await findExisting()

  if (existing) {
    // A row with real data is left alone; only an empty barcode cache is filled.
    if (!food.barcode || !isFoodDataEmpty(existing)) return { food: existing, created: false }

    // Still empty at write time, so a concurrent save is not overwritten
    let update = admin.from('foods').update(food).eq('id', existing.id).is('user_id', null)
    for (const field of MACRO_FIELDS) update = update.eq(field, 0)
    for (const field of MICRO_FIELDS) update = update.is(field, null)
    const { data, error } = await update.select().maybeSingle()
    if (error) throw mapPostgrestError(error)
    if (data) return { food: data, created: false }

    const filled = await findExisting()
    if (!filled) throw new Error('Catalog row disappeared during save')
    return { food: filled, created: false }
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
    throw mapPostgrestError(error)
  }
  return { food: data, created: true }
}
