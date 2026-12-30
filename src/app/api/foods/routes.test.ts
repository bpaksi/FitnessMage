import { beforeEach, describe, expect, it, vi } from 'vitest'
import { AuthError, ServiceError } from '@/lib/api/errors'
import { signFoodPreview, verifyFoodPreview } from '@/lib/foods/preview-token'
import type { CatalogFood } from '@/lib/foods/schema'
import { createFakeSupabase, type FakeResult } from '@/test/fake-supabase'

const mocks = vi.hoisted(() => ({ resolveUser: vi.fn(), createAdminClient: vi.fn() }))
vi.mock('@/lib/auth/resolve-user', () => ({ resolveUser: mocks.resolveUser }))
vi.mock('@/lib/supabase/admin', () => ({ createAdminClient: mocks.createAdminClient }))
// This file makes more lookups than one user's per-minute limit allows
vi.mock('@/lib/api/rate-limit', () => ({
  barcodeLimiter: async () => ({ success: true }),
  usdaSearchLimiter: async () => ({ success: true }),
}))

import { POST as createFood } from './route'
import { DELETE as deleteFood, PUT as updateFood } from './[id]/route'
import { GET as lookupBarcode, POST as saveBarcode } from './barcode/route'
import { GET as debugBarcode } from './barcode/debug/route'
import { GET as searchFoods } from './search/route'

const USER = '00000000-0000-4000-8000-00000000000a'
const OTHER = '00000000-0000-4000-8000-00000000000b'
const ID = '10000000-0000-4000-8000-000000000001'

let user: ReturnType<typeof createFakeSupabase>
let admin: ReturnType<typeof createFakeSupabase>

function signIn(results: FakeResult[] = [], authMethod = 'session') {
  user = createFakeSupabase(results)
  mocks.resolveUser.mockResolvedValue({ userId: USER, authMethod, supabase: user.client })
}

function asAdmin(results: FakeResult[] = []) {
  admin = createFakeSupabase(results)
  mocks.createAdminClient.mockReturnValue(admin.client)
}

const req = (url: string, method = 'GET', body?: unknown) =>
  new Request(`http://localhost${url}`, {
    method,
    ...(body === undefined ? {} : { body: typeof body === 'string' ? body : JSON.stringify(body) }),
  })

const ctx = (id = ID) => ({ params: Promise.resolve({ id }) })

const usdaHit = {
  fdcId: 1,
  description: 'PEANUT BUTTER',
  dataType: 'Branded',
  gtinUpc: '012345678905',
  foodNutrients: [
    { nutrientId: 1008, value: 190 },
    { nutrientId: 1003, value: 7 },
    { nutrientId: 1005, value: 8 },
    { nutrientId: 1004, value: 16 },
  ],
}

/** Stub the external providers by host. */
function stubProviders(handlers: { off?: () => Response; usda?: () => Response }) {
  const fetchMock = vi.fn(async (input: string | URL) => {
    const url = String(input)
    const handler = url.includes('openfoodfacts') ? handlers.off : handlers.usda
    if (!handler) throw new TypeError('fetch failed')
    return handler()
  })
  vi.stubGlobal('fetch', fetchMock)
  return fetchMock
}

const json = (body: unknown, status = 200) => () => Response.json(body, { status })

const catalogFood: CatalogFood = {
  name: 'Peanut Butter',
  brand: null,
  barcode: '012345678905',
  serving_size: '2 tbsp',
  calories: 190,
  protein: 7,
  carbs: 8,
  fat: 16,
  source: 'usda',
}

beforeEach(() => {
  vi.resetAllMocks()
  vi.unstubAllGlobals()
  vi.unstubAllEnvs()
  vi.stubEnv('SUPABASE_SERVICE_ROLE_KEY', 'test-service-key')
  vi.stubEnv('USDA_API_KEY', 'test-usda-key')
  vi.spyOn(console, 'error').mockImplementation(() => {})
  signIn()
  asAdmin()
})

describe('authentication', () => {
  it('reports an auth outage as 503, which does not unlink a device', async () => {
    mocks.resolveUser.mockRejectedValue(new ServiceError())
    expect((await searchFoods(req('/x?q=oats'))).status).toBe(503)
  })

  it.each([
    ['create', () => createFood(req('/api/foods', 'POST', {}))],
    ['update', () => updateFood(req('/x', 'PUT', {}), ctx())],
    ['delete', () => deleteFood(req('/x', 'DELETE'), ctx())],
    ['search', () => searchFoods(req('/x?q=oats'))],
    ['barcode lookup', () => lookupBarcode(req('/x?code=012345678905'))],
    ['barcode save', () => saveBarcode(req('/x', 'POST', {}))],
    ['barcode debug', () => debugBarcode(req('/x?code=012345678905'))],
  ])('rejects an anonymous %s', async (_label, call) => {
    mocks.resolveUser.mockRejectedValue(new AuthError())
    const fetchMock = stubProviders({})

    expect((await call()).status).toBe(401)
    expect(mocks.createAdminClient).not.toHaveBeenCalled()
    expect(fetchMock).not.toHaveBeenCalled()
  })
})

describe('POST /api/foods', () => {
  const valid = { name: 'Soup', serving_size: '1 cup', calories: 90 }

  it('sets the owner and source on the server', async () => {
    signIn([{ data: { id: ID } }])
    const res = await createFood(req('/api/foods', 'POST', { ...valid, barcode: '', brand: '', protein: null }))

    expect(res.status).toBe(201)
    expect(user.argsOf('insert')?.[0]).toEqual({
      name: 'Soup',
      serving_size: '1 cup',
      barcode: null,
      brand: null,
      calories: 90,
      protein: 0,
      carbs: 0,
      fat: 0,
      source: 'manual',
      user_id: USER,
    })
  })

  it.each([
    ['user_id', { user_id: OTHER }],
    ['shared ownership', { user_id: null }],
    ['id', { id: ID }],
    ['source', { source: 'usda' }],
    ['contribution status', { contribution_status: 'approved' }],
    ['unknown field', { nope: 1 }],
    ['negative calories', { calories: -1 }],
    ['text protein', { protein: '7' }],
    ['absurd fat', { fat: 1e12 }],
    ['negative micronutrient', { sodium: -5 }],
    ['bad category', { category: 'drug' }],
    ['blank name', { name: '   ' }],
  ])('rejects %s without writing', async (_label, extra) => {
    const res = await createFood(req('/api/foods', 'POST', { ...valid, ...extra }))

    expect(res.status).toBe(400)
    expect(user.queries).toHaveLength(0)
  })

  it('answers 400, not 401, to a malformed body', async () => {
    expect((await createFood(req('/api/foods', 'POST', '{'))).status).toBe(400)
  })

  it('does not leak database errors', async () => {
    signIn([{ error: { message: 'relation "secret" does not exist' } }])
    const res = await createFood(req('/api/foods', 'POST', valid))

    expect(res.status).toBe(500)
    expect(await res.text()).not.toContain('secret')
  })
})

describe('PUT /api/foods/[id]', () => {
  it('changes only the fields sent', async () => {
    signIn([{ data: { user_id: USER } }, { data: { id: ID } }])
    const res = await updateFood(req('/x', 'PUT', { calories: 120, brand: null }), ctx())

    expect(res.status).toBe(200)
    expect(user.argsOf('update')?.[0]).toEqual({ calories: 120, brand: null })
  })

  it.each([
    ['a shared catalog food', { user_id: null }, 403],
    ['a food RLS hides', null, 404],
  ])('refuses %s', async (_label, row, status) => {
    signIn([{ data: row }])
    const res = await updateFood(req('/x', 'PUT', { calories: 1 }), ctx())

    expect(res.status).toBe(status)
    expect(user.argsOf('update')).toBeUndefined()
  })

  it.each([{ user_id: OTHER }, { user_id: null }, { source: 'usda' }, { calories: -1 }, {}])(
    'rejects %j',
    async (body) => {
      expect((await updateFood(req('/x', 'PUT', body), ctx())).status).toBe(400)
      expect(user.queries).toHaveLength(0)
    },
  )
})

describe('DELETE /api/foods/[id]', () => {
  it('refuses a shared catalog food', async () => {
    signIn([{ data: { user_id: null } }])
    expect((await deleteFood(req('/x', 'DELETE'), ctx())).status).toBe(403)
    expect(user.argsOf('delete')).toBeUndefined()
  })

  it('explains that a food in a saved meal cannot be deleted', async () => {
    signIn([{ data: { user_id: USER } }, { error: { message: 'fk', code: '23503' } }])
    const res = await deleteFood(req('/x', 'DELETE'), ctx())

    expect(res.status).toBe(409)
    expect((await res.json()).error).toContain('saved meal')
  })

  it('explains that a logged food cannot be deleted', async () => {
    signIn([{ data: { user_id: USER } }, { error: { message: 'check', code: '23514' } }])
    const res = await deleteFood(req('/x', 'DELETE'), ctx())

    expect(res.status).toBe(409)
    expect((await res.json()).error).toContain('in your log')
  })
})

describe('GET /api/foods/search', () => {
  const punctuation = 'a,b) "c" 100%_(d).*'

  it('passes punctuation through as a bound value', async () => {
    signIn([{ data: [] }])
    const fetchMock = stubProviders({ usda: json({ foods: [] }) })
    const res = await searchFoods(req(`/x?q=${encodeURIComponent(punctuation)}`))

    expect(res.status).toBe(200)
    expect(user.argsOf('rpc')?.[0]).toEqual({ search_term: punctuation })
    expect(user.argsOf('or')).toBeUndefined()
    expect(new URL(String(fetchMock.mock.calls[0][0])).searchParams.get('query')).toBe(punctuation)
  })

  it('returns an empty list when there are genuinely no matches', async () => {
    signIn([{ data: [] }])
    stubProviders({ usda: json({ foods: [] }) })
    const res = await searchFoods(req('/x?q=zzzz'))

    expect(res.status).toBe(200)
    expect(await res.json()).toEqual([])
    expect(res.headers.get('X-Food-Provider-Status')).toBeNull()
  })

  it.each([
    ['answers with an error', { usda: json({}, 500) }],
    ['cannot be reached', {}],
  ])('reports unavailable when the provider %s', async (_label, providers) => {
    signIn([{ data: [] }])
    stubProviders(providers)
    const res = await searchFoods(req('/x?q=zzzz'))

    expect(res.status).toBe(503)
    expect((await res.json()).error).toContain('unavailable')
  })

  it('still returns local matches, flagged, when the provider is down', async () => {
    signIn([{ data: [{ id: ID, name: 'Oats', brand: null }] }])
    stubProviders({})
    const res = await searchFoods(req('/x?q=oats'))

    expect(res.status).toBe(200)
    expect(res.headers.get('X-Food-Provider-Status')).toBe('unavailable')
    expect(await res.json()).toHaveLength(1)
  })

  it('reports a failed local search as an error, not as no matches', async () => {
    signIn([{ error: { message: 'boom' } }])
    stubProviders({ usda: json({ foods: [] }) })
    expect((await searchFoods(req('/x?q=oats'))).status).toBe(500)
  })

  it('returns signed previews for provider results', async () => {
    signIn([{ data: [] }])
    stubProviders({ usda: json({ foods: [usdaHit] }) })
    const [preview] = await (await searchFoods(req('/x?q=peanut'))).json()

    expect(preview).toMatchObject({ id: '', user_id: null, name: 'Peanut Butter', source: 'usda' })
    expect(await verifyFoodPreview(preview.catalog_token)).toMatchObject({
      scope: 'shared',
      food: { calories: 190 },
    })
  })
})

describe('GET /api/foods/barcode', () => {
  it.each(['../../etc', '12345', 'X0012ABCDE', '1'.repeat(15)])(
    'never sends non-retail code %j to a provider',
    async (code) => {
      signIn([{ data: [] }])
      const fetchMock = stubProviders({})
      const res = await lookupBarcode(req(`/x?code=${encodeURIComponent(code)}`))

      expect(res.status).toBe(404)
      expect(fetchMock).not.toHaveBeenCalled()
    },
  )

  it('rejects an over-long code', async () => {
    expect((await lookupBarcode(req(`/x?code=${'1'.repeat(65)}`))).status).toBe(400)
  })

  it('finds the caller’s own food by any code, even with no nutrients', async () => {
    signIn([{ data: [{ user_id: USER, calories: 0, protein: 0, carbs: 0, fat: 0 }] }])
    const res = await lookupBarcode(req('/x?code=X0012ABCDE'))

    expect(res.status).toBe(200)
  })

  it('prefers the caller’s own food over the catalog row', async () => {
    const row = { calories: 1, protein: 0, carbs: 0, fat: 0 }
    signIn([{ data: [{ ...row, user_id: null }, { ...row, user_id: USER }] }])
    const res = await lookupBarcode(req('/x?code=012345678905'))

    expect((await res.json()).user_id).toBe(USER)
  })

  it('says not found when every provider answers with nothing', async () => {
    signIn([{ data: [] }])
    stubProviders({ off: json({ status: 0 }), usda: json({ foods: [] }) })
    expect((await lookupBarcode(req('/x?code=012345678905'))).status).toBe(404)
  })

  it.each([
    ['both providers are down', {}],
    ['only the fallback is down', { off: json({ status: 0 }) }],
  ])('says unavailable when %s', async (_label, providers) => {
    signIn([{ data: [] }])
    stubProviders(providers)
    expect((await lookupBarcode(req('/x?code=012345678905'))).status).toBe(503)
  })

  it('gives OpenFoodFacts a time limit', async () => {
    signIn([{ data: [] }])
    const fetchMock = stubProviders({ off: json({ status: 0 }), usda: json({ foods: [] }) })
    await lookupBarcode(req('/x?code=012345678905'))

    const [, init] = fetchMock.mock.calls[0] as unknown as [string, RequestInit]
    expect(init.signal).toBeInstanceOf(AbortSignal)
  })

  it('prefers the USDA entry that lists the scanned barcode', async () => {
    signIn([{ data: [] }])
    const other = { ...usdaHit, description: 'OTHER', gtinUpc: '999999999999' }
    stubProviders({ off: json({ status: 0 }), usda: json({ foods: [other, usdaHit] }) })
    const body = await (await lookupBarcode(req('/x?code=012345678905'))).json()

    expect(body.name).toBe('Peanut Butter')
  })

  const offProduct = json({
    status: 1,
    product: { product_name: 'Peanut Butter', nutriments: { 'energy-kcal_100g': 600, proteins_100g: 25 } },
  })

  it.each([
    ['OpenFoodFacts data for the code', { off: offProduct }, 'shared'],
    ['a USDA entry with this barcode', { off: json({ status: 0 }), usda: json({ foods: [usdaHit] }) }, 'shared'],
    [
      'a USDA entry with another barcode',
      { off: json({ status: 0 }), usda: json({ foods: [{ ...usdaHit, gtinUpc: '999999999999' }] }) },
      'personal',
    ],
    ['a fallback while a provider is down', { usda: json({ foods: [usdaHit] }) }, 'personal'],
  ])('scopes %s as %s', async (_label, providers, scope) => {
    signIn([{ data: [] }])
    stubProviders(providers)
    const body = await (await lookupBarcode(req('/x?code=012345678905'))).json()

    expect((await verifyFoodPreview(body.catalog_token))?.scope).toBe(scope)
  })

  describe('choosing a supplement', () => {
    const off = json({
      status: 1,
      product: { product_name: 'Vitamin D3', categories: 'Dietary supplements' },
    })
    const hit = { _id: '111', _score: 1, _source: { fullName: 'Vitamin D3', brandName: 'A' } }
    const label = { id: '111', fullName: 'Vitamin D3', ingredientRows: [], servingSizes: [] }

    const near = { _id: '222', _score: 1, _source: { fullName: 'Vitamin D3 5000', brandName: 'A' } }

    function stubDsld(search = json({ hits: [hit, near] }), labelResponse = json(label)) {
      const fetchMock = vi.fn(async (input: string | URL) => {
        const url = String(input)
        if (url.includes('openfoodfacts')) return off()
        if (url.includes('search-filter')) return search()
        return labelResponse()
      })
      vi.stubGlobal('fetch', fetchMock)
      return fetchMock
    }

    const choose = async (id: string) => {
      signIn([{ data: [] }])
      return lookupBarcode(req(`/x?code=012345678905&dsld_id=${id}`))
    }

    // Labels are matched by name, not barcode, so none may reach the catalog
    it.each([
      ['the exact match', '111'],
      ['another candidate', '222'],
    ])('keeps %s out of the shared catalog', async (_label, id) => {
      stubDsld()
      const body = await (await choose(id)).json()

      expect(body.source).toBe('dsld')
      expect((await verifyFoodPreview(body.catalog_token))?.scope).toBe('personal')
    })

    it('refuses a label that is not a candidate', async () => {
      const fetchMock = stubDsld()

      expect((await choose('999')).status).toBe(400)
      expect(fetchMock.mock.calls.map(([u]) => String(u)).join()).not.toContain('/label/')
    })

    it('calls an empty search a mismatch, not an outage', async () => {
      stubDsld(json({ hits: [] }))
      expect((await choose('111')).status).toBe(400)
    })

    it.each([
      ['the search fails', json({}, 500), json(label)],
      ['the label fails', json({ hits: [hit] }), json({}, 500)],
    ])('says unavailable when %s', async (_label, search, labelResponse) => {
      stubDsld(search, labelResponse)
      expect((await choose('111')).status).toBe(503)
    })
  })
})

describe('barcode follow-ups', () => {
  const emptyOwn = {
    id: ID, user_id: USER, barcode: '012345678905', source: 'openfoodfacts',
    calories: 0, protein: 0, carbs: 0, fat: 0,
    created_at: '2026-01-01T00:00:00Z', updated_at: '2026-01-01T00:00:00Z',
  }
  const offHit = json({
    status: 1,
    product: { product_name: 'Peanut Butter', nutriments: { 'energy-kcal_100g': 600 } },
  })
  const scan = (query = '') => lookupBarcode(req(`/x?code=012345678905${query}`))

  it.each([
    ['503 when a provider failed', { off: json({}, 500), usda: json({ foods: [usdaHit] }) }, 503],
    ['400 when no supplement applies', { off: json({ status: 0 }), usda: json({ foods: [usdaHit] }) }, 400],
  ])('never swaps a chosen supplement for another food: %s', async (_label, providers, status) => {
    stubProviders(providers)
    signIn([{ data: [] }])
    expect((await scan('&dsld_id=111')).status).toBe(status)
  })

  it('looks up an empty provider row again and fills it', async () => {
    stubProviders({ off: offHit })
    signIn([{ data: [emptyOwn] }, { data: { ...emptyOwn, calories: 600 } }])

    expect(await (await scan()).json()).toMatchObject({ id: ID, calories: 600 })
    expect(user.argsOf('update')?.[0]).toMatchObject({ calories: 600 })
    expect(user.argsOf('update')?.[0]).not.toHaveProperty('name')
  })

  it.each([
    ['the providers are down', {}],
    ['they have nothing new', { off: json({ status: 0 }), usda: json({ foods: [] }) }],
  ])('returns the empty row unchanged when %s', async (_label, providers) => {
    stubProviders(providers)
    signIn([{ data: [emptyOwn] }])

    const res = await scan()

    expect(res.status).toBe(200)
    expect(await res.json()).toMatchObject({ id: ID, calories: 0 })
    expect(user.argsOf('update')).toBeUndefined()
  })

  it('does not save a name-search guess made during an outage', async () => {
    stubProviders({
      off: json({}, 500),
      usda: json({ foods: [{ ...usdaHit, gtinUpc: '999999999999' }] }),
    })
    signIn([{ data: [emptyOwn] }])

    expect(await (await scan()).json()).toMatchObject({ id: ID, calories: 0 })
    expect(user.argsOf('update')).toBeUndefined()
  })

  it('only writes a row that is still unedited', async () => {
    stubProviders({ off: offHit })
    signIn([{ data: [emptyOwn] }, { data: null }])

    await scan()

    const write = user.queries.find((q) => q.calls.some(([method]) => method === 'update'))!
    expect(write.calls).toContainEqual(['eq', 'updated_at', emptyOwn.updated_at])
  })

  it('does not save a name-search match, even with every provider up', async () => {
    stubProviders({
      off: json({ status: 0 }),
      usda: json({ foods: [{ ...usdaHit, gtinUpc: '999999999999' }] }),
    })
    signIn([{ data: [emptyOwn] }])

    await scan()

    expect(user.argsOf('update')).toBeUndefined()
  })

  it('asks before filling a saved supplement from a label matched by name', async () => {
    vi.stubGlobal('fetch', vi.fn(async (input: string | URL) =>
      String(input).includes('openfoodfacts')
        ? Response.json({
            status: 1,
            product: { product_name: 'Vitamin D3', categories: 'Dietary supplements' },
          })
        : Response.json({
            hits: [{ _id: '111', _score: 1, _source: { fullName: 'Vitamin D3', brandName: 'A' } }],
          }),
    ))
    signIn([{ data: [emptyOwn] }])

    const body = await (await scan()).json()

    expect(body).toMatchObject({ needs_dsld_selection: true, saved_food: { id: ID } })
    expect(user.argsOf('update')).toBeUndefined()
  })

  it.each([
    ['a hand-entered', { source: 'manual' }],
    ['an edited', { updated_at: '2026-02-01T00:00:00Z' }],
  ])('leaves %s empty food alone', async (_label, change) => {
    const fetchMock = stubProviders({ off: offHit })
    signIn([{ data: [{ ...emptyOwn, ...change }] }])

    expect((await scan()).status).toBe(200)
    expect(fetchMock).not.toHaveBeenCalled()
  })

  it('reports an outage, not a conflict, when the duplicate cannot be read back', async () => {
    signIn([{ error: { code: '23505', message: 'duplicate' } }, { error: { message: 'fetch failed' } }])
    const token = await signFoodPreview(catalogFood, 'personal')

    const res = await saveBarcode(
      req('/x', 'POST', { ...catalogFood, id: '', catalog_token: token }),
    )

    expect(res.status).toBe(503)
  })
})

describe('POST /api/foods/barcode', () => {
  // An unsigned ("alg": "none") token, which must never be accepted
  const unsignedToken = `${Buffer.from('{"alg":"none"}').toString('base64url')}.e30.`

  const preview = async (extra: Record<string, unknown> = {}) => ({
    ...catalogFood,
    id: '',
    user_id: null,
    created_at: 'now',
    updated_at: 'now',
    catalog_token: await signFoodPreview(catalogFood, 'shared'),
    ...extra,
  })

  it('saves a hand-picked match to the user’s own foods only', async () => {
    signIn([{ data: { id: ID, user_id: USER } }])
    const catalog_token = await signFoodPreview(catalogFood, 'personal')
    const res = await saveBarcode(req('/x', 'POST', await preview({ catalog_token })))

    expect(res.status).toBe(201)
    expect(user.argsOf('insert')?.[0]).toEqual({ ...catalogFood, user_id: USER })
    expect(mocks.createAdminClient).not.toHaveBeenCalled()
  })

  it('writes the signed food to the catalog, ignoring altered values', async () => {
    asAdmin([{ data: null }, { data: { id: ID } }])
    const res = await saveBarcode(req('/x', 'POST', await preview({ name: 'Poisoned', calories: 0 })))

    expect(res.status).toBe(201)
    expect(admin.argsOf('insert')?.[0]).toEqual({ ...catalogFood, user_id: null })
    expect(admin.argsOf('is')).toEqual(['user_id', null])
  })

  it('never overwrites a catalog row that has data', async () => {
    asAdmin([{ data: { id: ID, calories: 5, protein: 0, carbs: 0, fat: 0 } }])
    const res = await saveBarcode(req('/x', 'POST', await preview()))

    expect(res.status).toBe(200)
    expect(admin.argsOf('update')).toBeUndefined()
    expect(admin.argsOf('insert')).toBeUndefined()
  })

  it('keeps what a concurrent save wrote to an empty row', async () => {
    const empty = { id: ID, calories: 0, protein: 0, carbs: 0, fat: 0 }
    asAdmin([{ data: empty }, { data: null }, { data: { ...empty, calories: 7 } }])
    const res = await saveBarcode(req('/x', 'POST', await preview()))

    expect((await res.json()).calories).toBe(7)
    expect(admin.queries[1].calls).toContainEqual(['eq', 'calories', 0])
    expect(admin.queries[1].calls).toContainEqual(['is', 'sodium', null])
  })

  it('fills in an empty cached catalog row', async () => {
    asAdmin([{ data: { id: ID, calories: 0, protein: 0, carbs: 0, fat: 0 } }, { data: { id: ID } }])
    await saveBarcode(req('/x', 'POST', await preview()))

    expect(admin.argsOf('update')?.[0]).toEqual(catalogFood)
  })

  it.each([
    ['another user as owner', { user_id: OTHER }],
    ['a real row id', { id: ID }],
    ['contribution fields', { contribution_status: 'approved' }],
    ['manual source', { source: 'manual' }],
    ['a forged token', { catalog_token: unsignedToken }],
    ['no token', { catalog_token: undefined }],
    ['negative calories', { calories: -10 }],
  ])('rejects %s', async (_label, extra) => {
    const res = await saveBarcode(req('/x', 'POST', await preview(extra)))

    expect(res.status).toBe(400)
    expect(mocks.createAdminClient).not.toHaveBeenCalled()
  })

  it('rejects a token signed with another key', async () => {
    const body = await preview()
    vi.stubEnv('SUPABASE_SERVICE_ROLE_KEY', 'rotated')
    expect((await saveBarcode(req('/x', 'POST', body))).status).toBe(400)
  })
})

describe('GET /api/foods/barcode/debug', () => {
  it('does not exist in production', async () => {
    vi.stubEnv('NODE_ENV', 'production')
    expect((await debugBarcode(req('/x?code=012345678905'))).status).toBe(404)
    expect(mocks.resolveUser).not.toHaveBeenCalled()
  })

  it('is closed to device tokens', async () => {
    signIn([], 'device-token')
    expect((await debugBarcode(req('/x?code=012345678905'))).status).toBe(403)
  })

  it('does not echo provider error text', async () => {
    signIn([{ data: null, error: { message: 'internal schema detail' } }])
    vi.stubGlobal('fetch', vi.fn().mockRejectedValue(new Error('https://api?api_key=test-usda-key')))
    const body = await (await debugBarcode(req('/x?code=012345678905'))).text()

    expect(body).not.toContain('test-usda-key')
    expect(body).not.toContain('internal schema detail')
  })
})
