import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'
import type { DailyLogEntry, DailySummary, MealType } from '@/lib/types/log'
import {
  apiClient,
  isAuthLossError,
  resetAuthRedirectGuard,
  setApiClientNavigator,
} from './api-client'
import {
  applyOptimisticEntryDelete,
  applyOptimisticEntryEdit,
  applyOptimisticEntryMove,
  applyOptimisticSummaryAdd,
  runOptimisticMutation,
} from './optimistic-log'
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

const CONFIRMED_ENTRY: DailyLogEntry = {
  id: 'log-1',
  user_id: 'user-1',
  date: '2026-04-01',
  food_id: 'food-1',
  meal_id: null,
  meal_type: 'lunch',
  servings: 1,
  calories: 400,
  protein: 35,
  carbs: 40,
  fat: 10,
  logged_at: '2026-04-01T12:00:00.000Z',
  food: { id: 'food-1', name: 'Chicken Bowl', serving_size: '1 bowl', brand: null },
}

const CONFIRMED_SUMMARY: DailySummary = {
  date: '2026-04-01',
  totals: { calories: 400, protein: 35, carbs: 40, fat: 10, water: 2 },
  goals: { calories: 2000, protein: 150, carbs: 200, fat: 65, water: 8 },
  entries: [CONFIRMED_ENTRY],
  extendedNutrients: {},
}

describe('optimistic writes, rollback to confirmed totals, draft preservation, and retry', () => {
  const navigatedPaths: string[] = []

  beforeEach(() => {
    navigatedPaths.length = 0
    resetAuthRedirectGuard()
    setApiClientNavigator((p) => navigatedPaths.push(p))
    setupBrowserEnv()
    setDeviceToken('paired-phone-token')
  })

  afterEach(() => {
    setApiClientNavigator(null)
    vi.unstubAllGlobals()
    vi.restoreAllMocks()
  })

  it('restores last confirmed totals, preserves edit draft, leaves session intact, and retries on 503 DB outage', async () => {
    let cachedEntries: DailyLogEntry[] = [CONFIRMED_ENTRY]
    let cachedSummary: DailySummary = CONFIRMED_SUMMARY
    // Simulate in-progress EditEntrySheet draft
    let sheetOpen = true
    const draft: { servings: number; mealType: MealType } = { servings: 2, mealType: 'dinner' }
    let retryAction: (() => Promise<void>) | null = null

    const fetchMock = vi
      .fn()
      // First attempt: 503 DB outage
      .mockResolvedValueOnce(
        new Response(
          JSON.stringify({
            error: 'The service is temporarily unavailable. Please try again.',
            code: 'SERVICE_UNAVAILABLE',
          }),
          { status: 503, headers: { 'Content-Type': 'application/json' } },
        ),
      )
      // Retry attempt: succeeds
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

    const saveEdit = async () => {
      const prevEntries = cachedEntries
      const prevSummary = cachedSummary
      const { nextEntries, nextSummary } = applyOptimisticEntryEdit(
        prevEntries,
        prevSummary,
        CONFIRMED_ENTRY.id,
        draft.servings,
        draft.mealType,
      )

      await runOptimisticMutation({
        applyOptimistic: () => {
          cachedEntries = nextEntries
          if (nextSummary) cachedSummary = nextSummary
          // Verify optimistic totals changed before server responds
          expect(cachedSummary.totals.calories).toBe(800)
        },
        rollback: () => {
          cachedEntries = prevEntries
          cachedSummary = prevSummary
        },
        execute: () =>
          apiClient(`/api/log/${CONFIRMED_ENTRY.id}`, {
            method: 'PATCH',
            body: { servings: draft.servings, meal_type: draft.mealType },
          }),
        onSuccess: () => {
          sheetOpen = false
          retryAction = null
        },
        onFailure: (err) => {
          if (!isAuthLossError(err)) {
            retryAction = saveEdit
          }
        },
      })
    }

    await saveEdit()

    // Failed write restored exact last confirmed totals & entries
    expect(cachedSummary.totals).toEqual({ calories: 400, protein: 35, carbs: 40, fat: 10, water: 2 })
    expect(cachedEntries[0].servings).toBe(1)
    expect(cachedEntries[0].meal_type).toBe('lunch')
    // Draft & active session remain intact, no redirect
    expect(sheetOpen).toBe(true)
    expect(draft).toEqual({ servings: 2, mealType: 'dinner' })
    expect(getDeviceToken()).toBe('paired-phone-token')
    expect(navigatedPaths).toEqual([])
    expect(retryAction).not.toBeNull()

    // User clicks Retry -> succeeds and closes sheet
    await retryAction!()
    expect(sheetOpen).toBe(false)
    expect(cachedSummary.totals.calories).toBe(800)
    expect(cachedEntries[0].meal_type).toBe('dinner')
  })

  it('restores confirmed totals and keeps session + cached data intact on disconnected phone (TypeError)', async () => {
    let cachedEntries: DailyLogEntry[] = [CONFIRMED_ENTRY]
    let cachedSummary: DailySummary = CONFIRMED_SUMMARY
    vi.stubGlobal('fetch', vi.fn().mockRejectedValue(new TypeError('Failed to fetch')))

    const waterEntry: DailyLogEntry = {
      id: 'temp-water',
      user_id: '',
      date: '2026-04-01',
      food_id: 'water',
      meal_id: null,
      meal_type: 'snack',
      servings: 1,
      calories: 0,
      protein: 0,
      carbs: 0,
      fat: 0,
      logged_at: '2026-04-01T15:00:00.000Z',
      food: { id: 'water', name: 'Water', serving_size: '8 oz', brand: null },
    }

    const prevEntries = cachedEntries
    const prevSummary = cachedSummary

    const result = await runOptimisticMutation({
      applyOptimistic: () => {
        cachedEntries = [...prevEntries, waterEntry]
        cachedSummary = applyOptimisticSummaryAdd(prevSummary, waterEntry)!
        expect(cachedSummary.totals.water).toBe(3)
      },
      rollback: () => {
        cachedEntries = prevEntries
        cachedSummary = prevSummary
      },
      execute: () => apiClient('/api/log/water', { method: 'POST', body: { date: '2026-04-01' } }),
    })

    expect(result.ok).toBe(false)
    expect(cachedSummary.totals.water).toBe(2)
    expect(cachedEntries).toHaveLength(1)
    expect(getDeviceToken()).toBe('paired-phone-token')
    expect(navigatedPaths).toEqual([])
  })

  it('rolls back delete and move mutations cleanly and handles revoked device once', async () => {
    const { nextEntries: afterDelete, nextSummary: summaryAfterDelete } =
      applyOptimisticEntryDelete([CONFIRMED_ENTRY], CONFIRMED_SUMMARY, CONFIRMED_ENTRY)
    expect(afterDelete).toHaveLength(0)
    expect(summaryAfterDelete?.totals.calories).toBe(0)

    const { nextEntries: afterMove } = applyOptimisticEntryMove(
      [CONFIRMED_ENTRY],
      CONFIRMED_SUMMARY,
      CONFIRMED_ENTRY.id,
      'dinner',
    )
    expect(afterMove[0].meal_type).toBe('dinner')

    // Confirmed 401 DEVICE_REVOKED rolls back totals and redirects to /link once
    let cachedSummary = CONFIRMED_SUMMARY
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
    const result = await runOptimisticMutation({
      applyOptimistic: () => {
        cachedSummary = summaryAfterDelete!
      },
      rollback: () => {
        cachedSummary = CONFIRMED_SUMMARY
      },
      execute: () => apiClient(`/api/log/${CONFIRMED_ENTRY.id}`, { method: 'DELETE' }),
      onFailure: (err) => {
        if (!isAuthLossError(err)) {
          showedRetryToast = true
        }
      },
    })

    expect(result.ok).toBe(false)
    expect(cachedSummary.totals.calories).toBe(400)
    expect(showedRetryToast).toBe(false)
    expect(getDeviceToken()).toBeNull()
    expect(navigatedPaths).toEqual(['/link'])
  })
})
