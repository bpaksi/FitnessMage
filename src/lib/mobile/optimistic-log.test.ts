import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'
import { initCache, internalMutate } from 'swr/_internal'
import type { State } from 'swr'
import type { DailyLogEntry, DailySummary, MealType } from '@/lib/types/log'
import type { Food } from '@/lib/types/food'
import {
  ApiClientError,
  apiClient,
  createIdempotencyKey,
  isAuthLossError,
  resetAuthRedirectGuard,
  setApiClientNavigator,
} from './api-client'
import {
  dailyLogKey,
  dailySummaryKey,
  executeOptimisticLogAdd,
  executeOptimisticLogDelete,
  executeOptimisticLogEdit,
  executeOptimisticLogMove,
  resetEntryMutationRevisions,
  runOptimisticMutation,
  type SwrMutateLike,
} from './optimistic-log'
import {
  createInitialManualSubmitState,
  submitManualFoodDraft,
} from './manual-submit'
import { getDeviceToken, setDeviceToken } from './token-store'

function setupBrowserEnv() {
  const storage = new Map<string, string>()
  let cookieJar = ''
  vi.stubGlobal('window', { location: { pathname: '/track', assign: vi.fn() } })
  vi.stubGlobal('localStorage', {
    getItem: (k: string) => storage.get(k) ?? null,
    setItem: (k: string, v: string) => storage.set(k, v),
    removeItem: (k: string) => storage.delete(k),
  })
  vi.stubGlobal('document', {
    get cookie() {
      return cookieJar
    },
    set cookie(val: string) {
      cookieJar = val.includes('max-age=0') ? '' : val.split(';')[0]
    },
  })
}

function createRealSwrHarness() {
  const backingMap = new Map<string, State<unknown, unknown>>()
  const initialized = initCache(backingMap, {})
  if (!initialized) throw new Error('Failed to initialize SWR cache')
  const [cache] = initialized
  const mutate: SwrMutateLike = (key, data, opts) =>
    (data === undefined && opts === undefined
      ? internalMutate(cache, key)
      : internalMutate(cache, key, data, opts)) as Promise<never>

  return {
    cache,
    mutate,
    seed<T>(key: string, data: T) {
      cache.set(key, { data })
    },
    seedError(key: string, error: unknown) {
      cache.set(key, { error })
    },
    getData<T>(key: string): T | undefined {
      return cache.get(key)?.data as T | undefined
    },
    getError(key: string): unknown {
      return cache.get(key)?.error
    },
  }
}

const MONDAY = '2026-04-06'
const TUESDAY = '2026-04-07'

const CONFIRMED_ENTRY: DailyLogEntry = {
  id: 'log-1',
  user_id: 'user-1',
  date: MONDAY,
  food_id: 'food-1',
  meal_id: null,
  meal_type: 'lunch',
  servings: 1,
  calories: 400,
  protein: 35,
  carbs: 40,
  fat: 10,
  logged_at: '2026-04-06T12:00:00.000Z',
  food: { id: 'food-1', name: 'Chicken Bowl', serving_size: '1 bowl', brand: null },
}

const CONFIRMED_WATER_1: DailyLogEntry = makeWaterEntry('water-1', MONDAY)
const CONFIRMED_WATER_2: DailyLogEntry = makeWaterEntry('water-2', MONDAY)

const CONFIRMED_MONDAY_SUMMARY: DailySummary = {
  date: MONDAY,
  totals: { calories: 400, protein: 35, carbs: 40, fat: 10, water: 2 },
  goals: { calories: 2000, protein: 150, carbs: 200, fat: 65, water: 8 },
  entries: [CONFIRMED_ENTRY, CONFIRMED_WATER_1, CONFIRMED_WATER_2],
  extendedNutrients: {},
}

const TUESDAY_ENTRY: DailyLogEntry = {
  ...CONFIRMED_ENTRY,
  id: 'log-tue-1',
  date: TUESDAY,
  calories: 250,
  protein: 20,
  carbs: 25,
  fat: 8,
}

const CONFIRMED_TUESDAY_SUMMARY: DailySummary = {
  date: TUESDAY,
  totals: { calories: 250, protein: 20, carbs: 25, fat: 8, water: 1 },
  goals: { calories: 2000, protein: 150, carbs: 200, fat: 65, water: 8 },
  entries: [TUESDAY_ENTRY],
  extendedNutrients: {},
}

function makeWaterEntry(id: string, date: string): DailyLogEntry {
  return {
    id,
    user_id: '',
    date,
    food_id: 'water',
    meal_id: null,
    meal_type: 'snack',
    servings: 1,
    calories: 0,
    protein: 0,
    carbs: 0,
    fat: 0,
    logged_at: '2026-04-06T15:00:00.000Z',
    food: { id: 'water', name: 'Water', serving_size: '8 oz', brand: null },
  }
}

describe('SWR key-pinned optimistic writes, overlapping races, date switches, and manual retry', () => {
  const navigatedPaths: string[] = []

  beforeEach(() => {
    navigatedPaths.length = 0
    resetAuthRedirectGuard()
    resetEntryMutationRevisions()
    setApiClientNavigator((p) => navigatedPaths.push(p))
    setupBrowserEnv()
    setDeviceToken('paired-phone-token')
  })

  afterEach(() => {
    setApiClientNavigator(null)
    vi.unstubAllGlobals()
    vi.restoreAllMocks()
  })

  it('handles overlapping + Water taps without phantom glasses or losing confirmed entries', async () => {
    const swr = createRealSwrHarness()
    swr.seed(dailyLogKey(MONDAY), [CONFIRMED_ENTRY])
    swr.seed(dailySummaryKey(MONDAY), CONFIRMED_MONDAY_SUMMARY)

    let rejectA!: (err: Error) => void
    let resolveB!: (entry: DailyLogEntry) => void

    const opA = executeOptimisticLogAdd({
      cache: swr.cache,
      mutate: swr.mutate,
      targetDate: MONDAY,
      optimisticEntry: makeWaterEntry('temp-water-A', MONDAY),
      execute: () => new Promise<DailyLogEntry>((_res, rej) => { rejectA = rej }),
    })

    const opB = executeOptimisticLogAdd({
      cache: swr.cache,
      mutate: swr.mutate,
      targetDate: MONDAY,
      optimisticEntry: makeWaterEntry('temp-water-B', MONDAY),
      execute: () => new Promise<DailyLogEntry>((res) => { resolveB = res }),
    })

    // Both optimistic glasses visible while in flight
    expect(swr.getData<DailySummary>(dailySummaryKey(MONDAY))?.totals.water).toBe(4)

    // Case 1: B succeeds first, then A fails
    resolveB(makeWaterEntry('confirmed-water-B', MONDAY))
    await opB
    rejectA(new TypeError('Failed to fetch'))
    await opA

    const entriesAfter = swr.getData<DailyLogEntry[]>(dailyLogKey(MONDAY))!
    const summaryAfter = swr.getData<DailySummary>(dailySummaryKey(MONDAY))!
    expect(entriesAfter.map((e) => e.id)).toEqual(['log-1', 'confirmed-water-B'])
    expect(summaryAfter.totals.water).toBe(3)
  })

  it('handles overlapping + Water where A succeeds first then B fails without leaving temp-A', async () => {
    const swr = createRealSwrHarness()
    swr.seed(dailyLogKey(MONDAY), [CONFIRMED_ENTRY])
    swr.seed(dailySummaryKey(MONDAY), CONFIRMED_MONDAY_SUMMARY)

    let resolveA!: (entry: DailyLogEntry) => void
    let rejectB!: (err: Error) => void

    const opA = executeOptimisticLogAdd({
      cache: swr.cache,
      mutate: swr.mutate,
      targetDate: MONDAY,
      optimisticEntry: makeWaterEntry('temp-water-A', MONDAY),
      execute: () => new Promise<DailyLogEntry>((res) => { resolveA = res }),
    })

    const opB = executeOptimisticLogAdd({
      cache: swr.cache,
      mutate: swr.mutate,
      targetDate: MONDAY,
      optimisticEntry: makeWaterEntry('temp-water-B', MONDAY),
      execute: () => new Promise<DailyLogEntry>((_res, rej) => { rejectB = rej }),
    })

    resolveA(makeWaterEntry('confirmed-water-A', MONDAY))
    await opA
    rejectB(new TypeError('Failed to fetch'))
    await opB

    const entriesAfter = swr.getData<DailyLogEntry[]>(dailyLogKey(MONDAY))!
    const summaryAfter = swr.getData<DailySummary>(dailySummaryKey(MONDAY))!
    expect(entriesAfter.map((e) => e.id)).toEqual(['log-1', 'confirmed-water-A'])
    expect(summaryAfter.totals.water).toBe(3)
  })

  it('handles two overlapping failed + Water taps leaving zero phantom glasses', async () => {
    const swr = createRealSwrHarness()
    swr.seed(dailyLogKey(MONDAY), [CONFIRMED_ENTRY])
    swr.seed(dailySummaryKey(MONDAY), CONFIRMED_MONDAY_SUMMARY)

    let rejectA!: (err: Error) => void
    let rejectB!: (err: Error) => void

    const opA = executeOptimisticLogAdd({
      cache: swr.cache,
      mutate: swr.mutate,
      targetDate: MONDAY,
      optimisticEntry: makeWaterEntry('temp-water-A', MONDAY),
      execute: () => new Promise<DailyLogEntry>((_res, rej) => { rejectA = rej }),
    })

    const opB = executeOptimisticLogAdd({
      cache: swr.cache,
      mutate: swr.mutate,
      targetDate: MONDAY,
      optimisticEntry: makeWaterEntry('temp-water-B', MONDAY),
      execute: () => new Promise<DailyLogEntry>((_res, rej) => { rejectB = rej }),
    })

    rejectA(new TypeError('Offline'))
    await opA
    rejectB(new TypeError('Offline'))
    await opB

    expect(swr.getData<DailyLogEntry[]>(dailyLogKey(MONDAY))).toEqual([CONFIRMED_ENTRY])
    expect(swr.getData<DailySummary>(dailySummaryKey(MONDAY))?.totals.water).toBe(2)
  })

  it('pins rollback to the originating date so switching dates mid-request never corrupts the newly selected day', async () => {
    const swr = createRealSwrHarness()
    swr.seed(dailyLogKey(MONDAY), [CONFIRMED_ENTRY])
    swr.seed(dailySummaryKey(MONDAY), CONFIRMED_MONDAY_SUMMARY)
    swr.seed(dailyLogKey(TUESDAY), [TUESDAY_ENTRY])
    swr.seed(dailySummaryKey(TUESDAY), CONFIRMED_TUESDAY_SUMMARY)

    let rejectMondayEdit!: (err: Error) => void
    const mondayEdit = executeOptimisticLogEdit({
      cache: swr.cache,
      mutate: swr.mutate,
      targetDate: MONDAY,
      entryId: CONFIRMED_ENTRY.id,
      servings: 2,
      mealType: 'dinner',
      execute: () => new Promise<DailyLogEntry>((_res, rej) => { rejectMondayEdit = rej }),
    })

    // Monday updated optimistically; Tuesday untouched
    expect(swr.getData<DailySummary>(dailySummaryKey(MONDAY))?.totals.calories).toBe(800)
    expect(swr.getData<DailySummary>(dailySummaryKey(TUESDAY))?.totals.calories).toBe(250)

    // User switches selected date to Tuesday while Monday's request is in flight, then Monday fails
    rejectMondayEdit(new TypeError('Network dropped'))
    await mondayEdit

    // Monday rolled back to 400 cal; Tuesday stayed 250 cal with Tuesday's entry
    expect(swr.getData<DailySummary>(dailySummaryKey(MONDAY))?.totals.calories).toBe(400)
    expect(swr.getData<DailyLogEntry[]>(dailyLogKey(MONDAY))?.[0].servings).toBe(1)
    expect(swr.getData<DailySummary>(dailySummaryKey(TUESDAY))?.totals.calories).toBe(250)
    expect(swr.getData<DailyLogEntry[]>(dailyLogKey(TUESDAY))).toEqual([TUESDAY_ENTRY])
  })

  it('leaves unloaded cache undefined and preserves SWR load errors on failed writes', async () => {
    const swr = createRealSwrHarness()
    const loadError = new ApiClientError({
      message: 'Unable to connect.',
      status: null,
      code: 'NETWORK_ERROR',
      kind: 'network',
      retryable: true,
    })
    // Simulate failed initial load: data is undefined, error is set
    swr.seedError(dailyLogKey(MONDAY), loadError)
    swr.seedError(dailySummaryKey(MONDAY), loadError)

    const result = await executeOptimisticLogAdd({
      cache: swr.cache,
      mutate: swr.mutate,
      targetDate: MONDAY,
      optimisticEntry: makeWaterEntry('temp-water-offline', MONDAY),
      execute: () => Promise.reject(new TypeError('Failed to fetch')),
    })

    expect(result.ok).toBe(false)
    // Cache MUST stay undefined (not become `[]`) and load error MUST stay intact
    expect(swr.getData(dailyLogKey(MONDAY))).toBeUndefined()
    expect(swr.getError(dailyLogKey(MONDAY))).toBe(loadError)
    expect(swr.getData(dailySummaryKey(MONDAY))).toBeUndefined()
    expect(swr.getError(dailySummaryKey(MONDAY))).toBe(loadError)
  })

  it('does NOT roll back a committed server write if onSuccess throws', async () => {
    let rolledBack = false
    await expect(
      runOptimisticMutation({
        applyOptimistic: () => {},
        rollback: () => {
          rolledBack = true
        },
        execute: async () => ({ id: 'committed-1' }),
        onSuccess: () => {
          throw new Error('Toast render error')
        },
      }),
    ).rejects.toThrow('Toast render error')

    expect(rolledBack).toBe(false)
  })

  it('restores confirmed totals, preserves edit draft, and succeeds on retry after 503 DB outage', async () => {
    const swr = createRealSwrHarness()
    swr.seed(dailyLogKey(MONDAY), [CONFIRMED_ENTRY])
    swr.seed(dailySummaryKey(MONDAY), CONFIRMED_MONDAY_SUMMARY)

    let sheetOpen = true
    const draft: { servings: number; mealType: MealType } = { servings: 2, mealType: 'dinner' }

    const fetchMock = vi
      .fn()
      .mockResolvedValueOnce(
        new Response(
          JSON.stringify({
            error: 'The service is temporarily unavailable. Please try again.',
            code: 'SERVICE_UNAVAILABLE',
          }),
          { status: 503, headers: { 'Content-Type': 'application/json' } },
        ),
      )
      .mockResolvedValueOnce(
        new Response(
          JSON.stringify({
            ...CONFIRMED_ENTRY,
            servings: 2,
            meal_type: 'dinner',
            calories: 800,
            protein: 70,
            carbs: 80,
            fat: 20,
          }),
          { status: 200, headers: { 'Content-Type': 'application/json' } },
        ),
      )
    vi.stubGlobal('fetch', fetchMock)

    const saveEdit = () =>
      executeOptimisticLogEdit({
        cache: swr.cache,
        mutate: swr.mutate,
        targetDate: MONDAY,
        entryId: CONFIRMED_ENTRY.id,
        servings: draft.servings,
        mealType: draft.mealType,
        execute: () =>
          apiClient<DailyLogEntry>(`/api/log/${CONFIRMED_ENTRY.id}`, {
            method: 'PATCH',
            body: { servings: draft.servings, meal_type: draft.mealType },
          }),
        onSuccess: () => {
          sheetOpen = false
        },
      })

    const first = await saveEdit()
    expect(first.ok).toBe(false)
    expect(swr.getData<DailySummary>(dailySummaryKey(MONDAY))?.totals.calories).toBe(400)
    expect(sheetOpen).toBe(true)
    expect(draft).toEqual({ servings: 2, mealType: 'dinner' })
    expect(getDeviceToken()).toBe('paired-phone-token')
    expect(navigatedPaths).toEqual([])

    const retry = await saveEdit()
    expect(retry.ok).toBe(true)
    expect(sheetOpen).toBe(false)
    expect(swr.getData<DailySummary>(dailySummaryKey(MONDAY))?.totals.calories).toBe(800)
  })

  it('rolls back delete & move cleanly and redirects once on confirmed DEVICE_REVOKED', async () => {
    const swr = createRealSwrHarness()
    swr.seed(dailyLogKey(MONDAY), [CONFIRMED_ENTRY])
    swr.seed(dailySummaryKey(MONDAY), CONFIRMED_MONDAY_SUMMARY)

    // Move failure rolls back meal_type
    const moveRes = await executeOptimisticLogMove({
      cache: swr.cache,
      mutate: swr.mutate,
      targetDate: MONDAY,
      entryId: CONFIRMED_ENTRY.id,
      targetMealType: 'dinner',
      execute: () => Promise.reject(new TypeError('Offline')),
    })
    expect(moveRes.ok).toBe(false)
    expect(swr.getData<DailyLogEntry[]>(dailyLogKey(MONDAY))?.[0].meal_type).toBe('lunch')

    // Delete with confirmed DEVICE_REVOKED restores totals, clears token, redirects once
    vi.stubGlobal(
      'fetch',
      vi.fn().mockResolvedValue(
        new Response(
          JSON.stringify({ error: 'This device is no longer linked.', code: 'DEVICE_REVOKED' }),
          { status: 401, headers: { 'Content-Type': 'application/json' } },
        ),
      ),
    )

    let showedRetryToast = false
    const delRes = await executeOptimisticLogDelete({
      cache: swr.cache,
      mutate: swr.mutate,
      targetDate: MONDAY,
      entry: CONFIRMED_ENTRY,
      execute: () => apiClient(`/api/log/${CONFIRMED_ENTRY.id}`, { method: 'DELETE' }),
      onFailure: (err) => {
        if (!isAuthLossError(err)) showedRetryToast = true
      },
    })

    expect(delRes.ok).toBe(false)
    expect(swr.getData<DailySummary>(dailySummaryKey(MONDAY))?.totals.calories).toBe(400)
    expect(swr.getData<DailyLogEntry[]>(dailyLogKey(MONDAY))).toHaveLength(1)
    expect(showedRetryToast).toBe(false)
    expect(getDeviceToken()).toBeNull()
    expect(navigatedPaths).toEqual(['/link'])
  })

  it('deduplicates cached entries when Retry succeeds for a write already fetched by background revalidation', async () => {
    const swr = createRealSwrHarness()
    const committedWater = makeWaterEntry('server-water-99', MONDAY)
    // Cache ALREADY contains `server-water-99` (e.g. revalidation recovered the lost response before user tapped Retry)
    swr.seed(dailyLogKey(MONDAY), [CONFIRMED_ENTRY, committedWater])
    swr.seed(dailySummaryKey(MONDAY), {
      ...CONFIRMED_MONDAY_SUMMARY,
      entries: [CONFIRMED_ENTRY, CONFIRMED_WATER_1, CONFIRMED_WATER_2, committedWater],
      totals: { calories: 400, protein: 35, carbs: 40, fat: 10, water: 3 },
    })

    const retryRes = await executeOptimisticLogAdd({
      cache: swr.cache,
      mutate: swr.mutate,
      targetDate: MONDAY,
      optimisticEntry: makeWaterEntry('temp-water-retry', MONDAY),
      // Server idempotency returns the already-committed entry
      execute: async () => committedWater,
    })

    expect(retryRes.ok).toBe(true)
    const finalEntries = swr.getData<DailyLogEntry[]>(dailyLogKey(MONDAY))!
    expect(finalEntries.map((e) => e.id)).toEqual(['log-1', 'server-water-99'])
    const finalSummary = swr.getData<DailySummary>(dailySummaryKey(MONDAY))!
    expect(finalSummary.entries.filter((e) => e.id === 'server-water-99')).toHaveLength(1)
    expect(finalSummary.totals.water).toBe(3)
  })

  it('restores exact last confirmed totals across overlapping failed edits and .5 rounding boundaries', async () => {
    const swr = createRealSwrHarness()
    const fractionalEntry: DailyLogEntry = {
      ...CONFIRMED_ENTRY,
      id: 'log-frac',
      servings: 1,
      calories: 100,
      protein: 10,
      carbs: 10,
      fat: 2,
    }
    const baseSummary: DailySummary = {
      ...CONFIRMED_MONDAY_SUMMARY,
      entries: [fractionalEntry],
      totals: { calories: 100, protein: 10, carbs: 10, fat: 2, water: 0 },
    }
    swr.seed(dailyLogKey(MONDAY), [fractionalEntry])
    swr.seed(dailySummaryKey(MONDAY), baseSummary)

    // Test 1: Overlapping edits to the same entry where BOTH fail (edit 1 fails first, then edit 2)
    let rejectEdit1!: (err: Error) => void
    let rejectEdit2!: (err: Error) => void

    const edit1 = executeOptimisticLogEdit({
      cache: swr.cache,
      mutate: swr.mutate,
      targetDate: MONDAY,
      entryId: fractionalEntry.id,
      servings: 2,
      mealType: 'lunch',
      execute: () => new Promise<DailyLogEntry>((_res, rej) => { rejectEdit1 = rej }),
    })

    const edit2 = executeOptimisticLogEdit({
      cache: swr.cache,
      mutate: swr.mutate,
      targetDate: MONDAY,
      entryId: fractionalEntry.id,
      servings: 3,
      mealType: 'dinner',
      execute: () => new Promise<DailyLogEntry>((_res, rej) => { rejectEdit2 = rej }),
    })

    rejectEdit1(new TypeError('Offline 1'))
    await edit1
    rejectEdit2(new TypeError('Offline 2'))
    await edit2

    expect(swr.getData<DailySummary>(dailySummaryKey(MONDAY))?.totals.calories).toBe(100)
    expect(swr.getData<DailyLogEntry[]>(dailyLogKey(MONDAY))?.[0].servings).toBe(1)

    // Test 2: Fractional .5 rounding boundary edit that fails -> restores exact 100 cal (not 101)
    const fracFail = await executeOptimisticLogEdit({
      cache: swr.cache,
      mutate: swr.mutate,
      targetDate: MONDAY,
      entryId: fractionalEntry.id,
      servings: 1.005,
      mealType: 'lunch',
      execute: () => Promise.reject(new TypeError('Offline')),
    })
    expect(fracFail.ok).toBe(false)
    expect(swr.getData<DailySummary>(dailySummaryKey(MONDAY))?.totals.calories).toBe(100)
  })

  it('manual-entry Retry never logs old Food A after user edits draft to Food B, mints fresh log key when meal/date changes, and guards concurrent submits', async () => {
    const state = createInitialManualSubmitState()
    const foodA: Food = {
      id: 'food-A',
      user_id: 'user-1',
      name: 'Food A',
      brand: null,
      serving_size: '1 bar',
      serving_size_grams: null,
      barcode: null,
      calories: 200,
      protein: 20,
      carbs: 20,
      fat: 5,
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
      created_at: '2026-04-06T00:00:00.000Z',
      updated_at: '2026-04-06T00:00:00.000Z',
    }
    const foodB: Food = { ...foodA, id: 'food-B', name: 'Food B', calories: 350 }

    const createCalls: Array<{ name: string; key: string }> = []
    const logCalls: Array<{ foodId: string; key: string }> = []

    // 1. Submit Food A for Breakfast -> create succeeds, log fails
    const step1 = await submitManualFoodDraft({
      state,
      values: { name: 'Food A', serving_size: '1 bar', calories: 200 },
      targetDate: MONDAY,
      targetMealType: 'breakfast',
      createFood: async (v, key) => {
        createCalls.push({ name: v.name, key })
        return foodA
      },
      logFood: async (f, key) => {
        logCalls.push({ foodId: f.id, key })
        return { ok: false, errorMessage: 'Unable to connect.' }
      },
    })
    expect(step1).toMatchObject({ status: 'failed' })
    expect(createCalls).toHaveLength(1)
    expect(logCalls).toHaveLength(1)

    // 2. Retry unchanged Food A for Breakfast -> reuses Food A & same logIdempotencyKey
    const step1Retry = await submitManualFoodDraft({
      state,
      values: { name: 'Food A', serving_size: '1 bar', calories: 200 },
      targetDate: MONDAY,
      targetMealType: 'breakfast',
      createFood: async (v, key) => {
        createCalls.push({ name: v.name, key })
        return foodA
      },
      logFood: async (f, key) => {
        logCalls.push({ foodId: f.id, key })
        return { ok: false, errorMessage: 'Still offline.' }
      },
    })
    expect(step1Retry).toMatchObject({ status: 'failed' })
    expect(createCalls).toHaveLength(1)
    expect(logCalls).toHaveLength(2)
    expect(logCalls[1].key).toBe(logCalls[0].key)

    // 2b. Switch mealType to Lunch -> reuses created Food A, but mints a FRESH logIdempotencyKey
    const step1Lunch = await submitManualFoodDraft({
      state,
      values: { name: 'Food A', serving_size: '1 bar', calories: 200 },
      targetDate: MONDAY,
      targetMealType: 'lunch',
      createFood: async (v, key) => {
        createCalls.push({ name: v.name, key })
        return foodA
      },
      logFood: async (f, key) => {
        logCalls.push({ foodId: f.id, key })
        return { ok: false, errorMessage: 'Still offline.' }
      },
    })
    expect(step1Lunch).toMatchObject({ status: 'failed' })
    expect(createCalls).toHaveLength(1)
    expect(logCalls).toHaveLength(3)
    expect(logCalls[2].key).not.toBe(logCalls[1].key)

    // 3. User edits form to Food B and submits -> create B fails
    const step2 = await submitManualFoodDraft({
      state,
      values: { name: 'Food B', serving_size: '1 bar', calories: 350 },
      targetDate: MONDAY,
      targetMealType: 'lunch',
      createFood: async (v, key) => {
        createCalls.push({ name: v.name, key })
        throw new ApiClientError({
          message: 'Service temporarily unavailable.',
          status: 503,
          code: 'SERVICE_UNAVAILABLE',
          kind: 'server',
          retryable: true,
        })
      },
      logFood: async (f, key) => {
        logCalls.push({ foodId: f.id, key })
        return { ok: true }
      },
    })
    expect(step2).toMatchObject({ status: 'failed' })
    expect(state.createdFood).toBeNull()

    // 4. User clicks Retry -> creates & logs Food B, NEVER Food A
    const step3 = await submitManualFoodDraft({
      state,
      values: { name: 'Food B', serving_size: '1 bar', calories: 350 },
      targetDate: MONDAY,
      targetMealType: 'lunch',
      createFood: async (v, key) => {
        createCalls.push({ name: v.name, key })
        return foodB
      },
      logFood: async (f, key) => {
        logCalls.push({ foodId: f.id, key })
        return { ok: true }
      },
    })
    expect(step3).toEqual({ status: 'succeeded' })
    expect(createCalls[2].name).toBe('Food B')
    expect(createCalls[2].key).toBe(createCalls[1].key)
    expect(logCalls[logCalls.length - 1].foodId).toBe('food-B')

    // 5. In-flight guard ignores concurrent double-clicks
    let finishCreate!: (food: Food) => void
    const concurrent1 = submitManualFoodDraft({
      state,
      values: { name: 'Food C', serving_size: '1 bar', calories: 100 },
      targetDate: MONDAY,
      targetMealType: 'dinner',
      createFood: () => new Promise<Food>((resolve) => { finishCreate = resolve }),
      logFood: async () => ({ ok: true }),
    })
    const concurrent2 = await submitManualFoodDraft({
      state,
      values: { name: 'Food C', serving_size: '1 bar', calories: 100 },
      targetDate: MONDAY,
      targetMealType: 'dinner',
      createFood: async () => foodB,
      logFood: async () => ({ ok: true }),
    })
    expect(concurrent2).toEqual({ status: 'ignored_in_flight' })
    finishCreate(foodB)
    expect(await concurrent1).toEqual({ status: 'succeeded' })
  })

  it('generates valid idempotency keys for retried POST operations', () => {
    const key1 = createIdempotencyKey()
    const key2 = createIdempotencyKey()
    expect(key1).not.toBe(key2)
    expect(key1.length).toBeGreaterThanOrEqual(8)
  })
})
