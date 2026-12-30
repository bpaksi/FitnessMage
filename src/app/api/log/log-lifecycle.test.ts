import { beforeEach, describe, expect, it, vi } from 'vitest'
import { restorePayload } from '@/lib/mobile/restore-payload'
import type { DailyLogEntry } from '@/lib/types/log'
import { scaleLogEntry } from '@/lib/utils/log-scale'
import { createFakeSupabase, type FakeResult } from '@/test/fake-supabase'

const resolveUser = vi.fn()
vi.mock('@/lib/auth/resolve-user', () => ({ resolveUser: (...args: unknown[]) => resolveUser(...args) }))

import { PATCH } from '@/app/api/log/[id]/route'
import { POST as copy } from '@/app/api/log/copy/route'
import { POST as logEntry } from '@/app/api/log/route'
import { POST as restore } from '@/app/api/log/restore/route'
import { DELETE as deleteMeal } from '@/app/api/meals/[id]/route'

const FOOD = '10000000-0000-4000-8000-00000000000a'
const MEAL = '20000000-0000-4000-8000-00000000000a'
const ENTRY = '30000000-0000-4000-8000-00000000000a'

function database(...results: FakeResult[]) {
  const fake = createFakeSupabase(results)
  resolveUser.mockResolvedValue({ userId: 'user-1', authMethod: 'device-token', supabase: fake.client })
  return fake
}

const without = (value: object, ...keys: string[]) =>
  Object.fromEntries(Object.entries(value).filter(([key]) => !keys.includes(key)))

const request = (method: string, body?: unknown) =>
  new Request('http://localhost/api/log', { method, body: body ? JSON.stringify(body) : undefined })

const params = { params: Promise.resolve({ id: ENTRY }) }

const mealEntry: DailyLogEntry = {
  id: ENTRY,
  user_id: 'user-1',
  date: '2026-03-11',
  food_id: null,
  meal_id: MEAL,
  meal_type: 'lunch',
  servings: 1,
  calories: 333.33,
  protein: 10.01,
  carbs: 50.05,
  fat: 5.55,
  logged_at: '2026-03-11T16:30:00.123456+00:00',
  base_servings: 1,
  base_calories: 333.33,
  base_protein: 10.01,
  base_carbs: 50.05,
  base_fat: 5.55,
  meal: { id: MEAL, name: 'Bowl', total_servings: 2 },
}
const originals = { calories: 333.33, protein: 10.01, carbs: 50.05, fat: 5.55 }

beforeEach(() => vi.clearAllMocks())

describe('editing servings', () => {
  it.each([1.5, 0.5, 0.25, 1 / 3])('returns the original totals after %s servings and back', (servings) => {
    const edited = { ...mealEntry, servings, ...scaleLogEntry(mealEntry, servings) }
    expect(scaleLogEntry(edited, 1)).toEqual(originals)
  })

  it.each([
    ['saved meal', mealEntry],
    ['food', { ...mealEntry, food_id: FOOD, meal_id: null }],
  ])('scales a %s from its snapshot without reading the food or recipe', async (_, entry) => {
    const stored = { ...entry, servings: 0.5, calories: 1, protein: 1, carbs: 1, fat: 1 }
    const fake = database({ data: stored }, { data: stored })

    const res = await PATCH(request('PATCH', { servings: 1 }), params)

    expect(res.status).toBe(200)
    // Same row, references untouched
    expect(fake.argsOf('update')).toEqual([{ servings: 1, ...originals }])
    expect(fake.queries.map((q) => q.target)).toEqual(['daily_log', 'daily_log'])
  })

  it('reports a failed write', async () => {
    database({ data: mealEntry }, { error: { message: 'fetch failed' } })
    const res = await PATCH(request('PATCH', { servings: 2 }), params)
    expect(res.status).toBe(503)
  })
})

describe('copying a group', () => {
  const group = { sourceDate: '2026-03-10', sourceMealType: 'lunch', targetDate: '2026-03-11' }
  const food = {
    food_id: FOOD, meal_id: null, meal_type: 'lunch', servings: 1.5,
    calories: 225, protein: 7.5, carbs: 40.5, fat: 3.75,
    food: { id: FOOD }, meal: null,
  }
  const meal = {
    food_id: null, meal_id: MEAL, meal_type: 'lunch', servings: 0.5,
    calories: 166.67, protein: 5.01, carbs: 25.03, fat: 2.78,
    food: null, meal: { id: MEAL },
  }
  const copied = (entry: typeof food | typeof meal) => ({
    ...without(entry, 'food', 'meal'), user_id: 'user-1', date: '2026-03-11',
  })

  it('carries the original nutrition to the copy', async () => {
    const snapshot = {
      base_servings: 1, base_calories: 150, base_protein: 1 / 3, base_carbs: 27, base_fat: 2.5,
    }
    const fake = database({ data: [{ ...food, ...snapshot }] }, { data: [] })

    await copy(request('POST', group))

    expect(fake.argsOf('insert')?.[0]).toEqual([expect.objectContaining(snapshot)])
  })

  it('writes foods and saved meals once, with their own values, in one insert', async () => {
    const fake = database({ data: [food, meal] }, { data: [] })

    const res = await copy(request('POST', group))

    expect(res.status).toBe(201)
    const inserts = fake.queries.flatMap((q) => q.calls).filter(([name]) => name === 'insert')
    expect(inserts).toEqual([['insert', [copied(food), copied(meal)]]])
  })

  it.each([
    ['food', { ...food, food: null }],
    ['saved meal', { ...meal, meal: null }],
  ])('copies nothing when a %s is missing', async (_, broken) => {
    const fake = database({ data: [food, broken] })

    const res = await copy(request('POST', group))

    expect(res.status).toBe(404)
    expect(fake.argsOf('insert')).toBeUndefined()
  })

  it('reports a failed write', async () => {
    database({ data: [food, meal] }, { error: { message: 'fetch failed' } })
    expect((await copy(request('POST', group))).status).toBe(503)
  })
})

describe('restoring a deleted entry', () => {
  const body = restorePayload(mealEntry)

  it('inserts the same id, time, type and values', async () => {
    const fake = database({ data: { id: MEAL } }, { data: mealEntry })

    const res = await restore(request('POST', body))

    expect(res.status).toBe(201)
    const stored = without(mealEntry, 'meal')
    expect(fake.argsOf('insert')).toEqual([{ ...stored, user_id: 'user-1' }])
  })

  it('omits a snapshot the entry never had', () => {
    const older = restorePayload({ ...mealEntry, base_servings: null, base_calories: undefined })
    expect(older).not.toHaveProperty('base_servings')
    expect(older).not.toHaveProperty('base_calories')
  })

  it('returns the existing row when retried', async () => {
    database({ data: { id: MEAL } }, { error: { message: 'duplicate', code: '23505' } }, { data: mealEntry })

    const res = await restore(request('POST', body))

    expect(res.status).toBe(200)
    expect(await res.json()).toMatchObject({ id: ENTRY })
  })

  it('rejects a half-filled snapshot', async () => {
    database()
    const partial = {
      ...restorePayload({ ...mealEntry, base_servings: null, base_calories: null, base_protein: null, base_carbs: null, base_fat: null }),
      base_servings: 1,
    }
    expect((await restore(request('POST', partial))).status).toBe(400)
  })

  it('explains that a deleted saved meal cannot be restored, and writes nothing', async () => {
    const fake = database({ data: null })

    const res = await restore(request('POST', body))

    expect(res.status).toBe(404)
    expect((await res.json()).error).toContain('saved meal no longer exists')
    expect(fake.argsOf('insert')).toBeUndefined()
  })

  it('rejects unknown fields and ambiguous references', async () => {
    database()
    expect((await restore(request('POST', { ...body, user_id: 'other' }))).status).toBe(400)
    expect((await restore(request('POST', { ...body, food_id: FOOD }))).status).toBe(400)
    expect((await restore(request('POST', { ...body, meal_id: null }))).status).toBe(400)
  })

  it('reports a failed write', async () => {
    database({ data: { id: MEAL } }, { error: { message: 'fetch failed' } })
    expect((await restore(request('POST', body))).status).toBe(503)
  })
})

describe('logging a saved meal', () => {
  it('keeps the original nutrition unrounded, so a small amount scales up exactly', async () => {
    const recipe = {
      total_servings: 3,
      foods: [{ servings: 1, food: { calories: 100, protein: 1, carbs: 1, fat: 1 } }],
    }
    const fake = database({ data: recipe }, { data: mealEntry })

    const res = await logEntry(
      request('POST', { meal_id: MEAL, date: '2026-03-11', meal_type: 'lunch', servings: 0.01 }),
    )

    expect(res.status).toBe(201)
    const [row] = fake.argsOf('insert') as [DailyLogEntry]
    expect(row).toMatchObject({ protein: 0, base_servings: 1, base_protein: 1 / 3 })
    expect(scaleLogEntry(row, 3).protein).toBe(1)
  })
})

describe('deleting a logged saved meal', () => {
  it('returns a conflict after a single delete, leaving ingredients alone', async () => {
    const fake = database({ error: { message: 'violates check constraint', code: '23514' } })

    const res = await deleteMeal(request('DELETE'), params)

    expect(res.status).toBe(409)
    expect(fake.queries.map((q) => q.target)).toEqual(['meals'])
  })
})
