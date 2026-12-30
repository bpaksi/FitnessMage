import { beforeEach, describe, expect, it, vi } from 'vitest'
import { AuthError } from '@/lib/api/errors'
import { createFakeSupabase, type FakeResult } from '@/test/fake-supabase'

const mocks = vi.hoisted(() => ({ resolveUser: vi.fn() }))
vi.mock('@/lib/auth/resolve-user', () => ({ resolveUser: mocks.resolveUser }))

import { POST as createMeal } from './route'
import { PUT as updateMeal } from './[id]/route'

const FOOD = '10000000-0000-4000-8000-000000000001'
const MEAL = '20000000-0000-4000-8000-000000000001'

let user: ReturnType<typeof createFakeSupabase>

function signIn(results: FakeResult[] = []) {
  user = createFakeSupabase(results)
  mocks.resolveUser.mockResolvedValue({ userId: 'u', authMethod: 'session', supabase: user.client })
}

const meal = { name: ' Porridge ', total_servings: 2, foods: [{ food_id: FOOD, servings: 1.5 }] }

const req = (method: string, body: unknown) =>
  new Request('http://localhost/api/meals', { method, body: JSON.stringify(body) })

const put = (body: unknown, id = MEAL) =>
  updateMeal(req('PUT', body), { params: Promise.resolve({ id }) })

const args = {
  p_name: 'Porridge',
  p_total_servings: 2,
  p_foods: meal.foods,
}

beforeEach(() => signIn())

describe('saving a meal', () => {
  it('creates with one database call', async () => {
    signIn([{ data: MEAL }])
    const res = await createMeal(req('POST', { id: MEAL, ...meal }))
    expect(res.status).toBe(201)
    expect(await res.json()).toEqual({ id: MEAL })
    expect(user.queries).toEqual([
      { target: 'save_meal', calls: [['rpc', { ...args, p_meal_id: MEAL, p_is_new: true }]] },
    ])
  })

  it('updates with one database call', async () => {
    signIn([{ data: MEAL }])
    const res = await put(meal)
    expect(res.status).toBe(200)
    expect(user.queries).toEqual([
      { target: 'save_meal', calls: [['rpc', { ...args, p_meal_id: MEAL, p_is_new: false }]] },
    ])
  })

  it.each([
    ['a blank name', { ...meal, name: ' ' }],
    ['a zero yield', { ...meal, total_servings: 0 }],
    ['text for a yield', { ...meal, total_servings: '2' }],
    ['zero servings', { ...meal, foods: [{ food_id: FOOD, servings: 0 }] }],
    ['an unsaved ingredient', { ...meal, foods: [{ food_id: '', servings: 1 }] }],
    ['no ingredient list', { name: 'x', total_servings: 1 }],
    ['an owner', { ...meal, user_id: 'someone' }],
  ])('rejects %s without touching the database', async (_label, body) => {
    expect((await createMeal(req('POST', body))).status).toBe(400)
    expect((await put(body)).status).toBe(400)
    expect(user.queries).toEqual([])
  })

  it.each([
    ['a missing ingredient', '23503', 400],
    ['a meal that is not the caller’s', 'P0002', 404],
    ['a database failure', 'XX000', 500],
  ])('reports %s', async (_label, code, status) => {
    signIn([{ error: { code, message: 'internal detail' } }])
    const res = await put(meal)
    expect(res.status).toBe(status)
    expect((await res.json()).error).not.toContain('internal detail')
  })

  it('answers 404 for a malformed meal id', async () => {
    expect((await put(meal, 'nope')).status).toBe(404)
    expect(user.queries).toEqual([])
  })

  it('requires sign-in', async () => {
    mocks.resolveUser.mockRejectedValue(new AuthError())
    expect((await createMeal(req('POST', meal))).status).toBe(401)
    expect((await put(meal)).status).toBe(401)
  })
})
