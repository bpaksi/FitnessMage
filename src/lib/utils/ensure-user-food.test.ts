import { describe, expect, it, vi } from 'vitest'
import { createClient as createRealSupabaseClient } from '@supabase/supabase-js'
import { ServiceError } from '@/lib/api/errors'
import { ensureUserFood } from './ensure-user-food'
import type { Food } from '@/lib/types/food'

const SHARED_WATER: Food = {
  id: 'shared-water-id',
  user_id: null,
  name: 'Water',
  brand: null,
  serving_size: '8 oz',
  serving_size_grams: null,
  barcode: null,
  calories: 0,
  protein: 0,
  carbs: 0,
  fat: 0,
  fiber: null,
  sugar: null,
  sodium: null,
  saturated_fat: null,
  trans_fat: null,
  cholesterol: null,
  potassium: null,
  vitamin_d: null,
  calcium: null,
  iron: null,
  category: 'food',
  vitamin_a: null,
  vitamin_c: null,
  vitamin_e: null,
  vitamin_k: null,
  thiamin: null,
  riboflavin: null,
  niacin: null,
  vitamin_b6: null,
  folate: null,
  vitamin_b12: null,
  choline: null,
  retinol: null,
  magnesium: null,
  phosphorus: null,
  zinc: null,
  copper: null,
  selenium: null,
  manganese: null,
  monounsaturated_fat: null,
  polyunsaturated_fat: null,
  caffeine: null,
  alcohol: null,
  water_content: null,
  source: 'manual',
  created_at: '2026-01-01T00:00:00.000Z',
  updated_at: '2026-01-01T00:00:00.000Z',
}

describe('ensureUserFood', () => {
  it('deterministically reuses an existing copy when duplicate user-owned rows exist (no PGRST116 / 404 regression)', async () => {
    const requestedUrls: string[] = []
    const supabase = createRealSupabaseClient('http://supabase.test', 'anon-key', {
      auth: { autoRefreshToken: false, persistSession: false },
      global: {
        fetch: async (input) => {
          const url = String(input)
          requestedUrls.push(url)
          // Simulate PostgREST returning 1 row due to order + limit=1 even though 2 copies exist in DB
          return new Response(JSON.stringify([{ id: 'copy-oldest' }]), {
            status: 200,
            headers: { 'Content-Type': 'application/json' },
          })
        },
      },
    })

    const id = await ensureUserFood(supabase, SHARED_WATER, 'user-1')
    expect(id).toBe('copy-oldest')
    expect(requestedUrls).toHaveLength(1)
    expect(requestedUrls[0]).toContain('limit=1')
    expect(requestedUrls[0]).toContain('order=created_at.asc')
  })

  it('coalesces concurrent calls for the same shared food so only one copy is inserted', async () => {
    let selectCount = 0
    let insertCount = 0

    const supabase = createRealSupabaseClient('http://supabase.test', 'anon-key', {
      auth: { autoRefreshToken: false, persistSession: false },
      global: {
        fetch: async (_input, init) => {
          const method = init?.method ?? 'GET'
          if (method === 'GET') {
            selectCount++
            await new Promise((r) => setTimeout(r, 15))
            return new Response(JSON.stringify([]), {
              status: 200,
              headers: { 'Content-Type': 'application/json' },
            })
          }
          insertCount++
          return new Response(JSON.stringify({ id: 'new-copy-id' }), {
            status: 201,
            headers: { 'Content-Type': 'application/json' },
          })
        },
      },
    })

    const [idA, idB] = await Promise.all([
      ensureUserFood(supabase, SHARED_WATER, 'user-concurrent'),
      ensureUserFood(supabase, SHARED_WATER, 'user-concurrent'),
    ])

    expect(idA).toBe('new-copy-id')
    expect(idB).toBe('new-copy-id')
    expect(selectCount).toBe(1)
    expect(insertCount).toBe(1)
  })

  it('maps database failures to sanitized ServiceError rather than 401 or raw SQL', async () => {
    const supabase = {
      from: vi.fn(() => ({
        select: vi.fn().mockReturnThis(),
        eq: vi.fn().mockReturnThis(),
        is: vi.fn().mockReturnThis(),
        order: vi.fn().mockReturnThis(),
        limit: vi.fn().mockResolvedValue({
          data: null,
          error: { code: '08006', message: 'connection to postgres://secret failed' },
        }),
      })),
    }

    await expect(
      ensureUserFood(supabase as never, SHARED_WATER, 'user-err'),
    ).rejects.toSatisfy(
      (err: unknown) =>
        err instanceof ServiceError &&
        err.status === 503 &&
        !err.userMessage.includes('postgres') &&
        !err.userMessage.includes('secret'),
    )
  })
})
