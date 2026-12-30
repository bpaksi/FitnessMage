import type { DailyLogEntry, DailySummary, MealType } from '@/lib/types/log'

export const dailyLogKey = (date: string) => `/api/log?date=${date}`
export const dailySummaryKey = (date: string) => `/api/log/daily?date=${date}`
export const favoritesKey = () => '/api/foods/favorites'

export interface SwrCacheLike {
  get(key: string): { data?: unknown; error?: unknown } | undefined
}

export type SwrMutateLike = <T = unknown>(
  key: string,
  data?: T | Promise<T> | ((current: T | undefined) => T | undefined),
  opts?: boolean | { revalidate?: boolean },
) => Promise<T | undefined>

function round1(value: number): number {
  return Math.round(value * 10) / 10
}

function isWaterEntry(entry: DailyLogEntry): boolean {
  return Boolean(entry.food_id && entry.food?.name === 'Water')
}

function adjustSummaryTotals(
  summary: DailySummary,
  delta: { calories: number; protein: number; carbs: number; fat: number; water: number },
): DailySummary['totals'] {
  return {
    calories: Math.max(0, Math.round(summary.totals.calories + delta.calories)),
    protein: Math.max(0, round1(summary.totals.protein + delta.protein)),
    carbs: Math.max(0, round1(summary.totals.carbs + delta.carbs)),
    fat: Math.max(0, round1(summary.totals.fat + delta.fat)),
    water: Math.max(0, round1(summary.totals.water + delta.water)),
  }
}

/**
 * Only mutates an SWR cache key when it already has loaded data (`data !== undefined`).
 * Never creates a synthetic `[]` entry for an unloaded key and never clears an SWR load error.
 */
export function updateLoadedCache<T>(
  cache: SwrCacheLike,
  mutate: SwrMutateLike,
  key: string,
  updater: (current: T) => T,
): void {
  const existing = cache.get(key)
  if (!existing || existing.data === undefined) return

  void mutate<T>(
    key,
    (current) => (current === undefined ? undefined : updater(current)),
    { revalidate: false },
  )
}

export function revalidateCacheKey(mutate: SwrMutateLike, key: string): void {
  void mutate(key)
}

export function appendLogEntry(
  current: DailyLogEntry[],
  entry: DailyLogEntry,
): DailyLogEntry[] {
  if (current.some((e) => e.id === entry.id)) return current
  return [...current, entry]
}

export function removeLogEntryById(
  current: DailyLogEntry[],
  id: string,
): DailyLogEntry[] {
  return current.filter((e) => e.id !== id)
}

export function replaceLogEntryById(
  current: DailyLogEntry[],
  targetId: string,
  replacement: DailyLogEntry,
): DailyLogEntry[] {
  const hasTarget = current.some((e) => e.id === targetId)
  if (!hasTarget) {
    return current.some((e) => e.id === replacement.id)
      ? current.map((e) => (e.id === replacement.id ? replacement : e))
      : [...current, replacement]
  }
  return current.map((e) => (e.id === targetId ? replacement : e))
}

export function applyOptimisticSummaryAdd(
  summary: DailySummary | undefined,
  entry: DailyLogEntry,
): DailySummary | undefined {
  if (!summary) return undefined
  if (summary.entries.some((e) => e.id === entry.id)) return summary
  const waterDelta = isWaterEntry(entry) ? Number(entry.servings) : 0
  return {
    ...summary,
    entries: [...summary.entries, entry],
    totals: adjustSummaryTotals(summary, {
      calories: Number(entry.calories),
      protein: Number(entry.protein),
      carbs: Number(entry.carbs),
      fat: Number(entry.fat),
      water: waterDelta,
    }),
  }
}

export function removeOptimisticSummaryEntry(
  summary: DailySummary | undefined,
  entryId: string,
): DailySummary | undefined {
  if (!summary) return undefined
  const existing = summary.entries.find((e) => e.id === entryId)
  if (!existing) return summary
  const waterDelta = isWaterEntry(existing) ? Number(existing.servings) : 0
  return {
    ...summary,
    entries: summary.entries.filter((e) => e.id !== entryId),
    totals: adjustSummaryTotals(summary, {
      calories: -Number(existing.calories),
      protein: -Number(existing.protein),
      carbs: -Number(existing.carbs),
      fat: -Number(existing.fat),
      water: -waterDelta,
    }),
  }
}

export function replaceOptimisticSummaryEntry(
  summary: DailySummary | undefined,
  targetId: string,
  replacement: DailyLogEntry,
): DailySummary | undefined {
  if (!summary) return undefined
  const existing = summary.entries.find((e) => e.id === targetId)
  if (!existing) {
    return applyOptimisticSummaryAdd(summary, replacement)
  }

  const prevWater = isWaterEntry(existing) ? Number(existing.servings) : 0
  const nextWater = isWaterEntry(replacement) ? Number(replacement.servings) : 0

  return {
    ...summary,
    entries: summary.entries.map((e) => (e.id === targetId ? replacement : e)),
    totals: adjustSummaryTotals(summary, {
      calories: Number(replacement.calories) - Number(existing.calories),
      protein: Number(replacement.protein) - Number(existing.protein),
      carbs: Number(replacement.carbs) - Number(existing.carbs),
      fat: Number(replacement.fat) - Number(existing.fat),
      water: nextWater - prevWater,
    }),
  }
}

export function computeEditedEntry(
  entry: DailyLogEntry,
  servings: number,
  mealType: MealType,
): DailyLogEntry {
  const ratio = entry.servings > 0 ? servings / entry.servings : 1
  return {
    ...entry,
    servings,
    meal_type: mealType,
    calories: Math.round(Number(entry.calories) * ratio * 100) / 100,
    protein: Math.round(Number(entry.protein) * ratio * 100) / 100,
    carbs: Math.round(Number(entry.carbs) * ratio * 100) / 100,
    fat: Math.round(Number(entry.fat) * ratio * 100) / 100,
  }
}

export function updateLogEntryInList(
  entries: DailyLogEntry[],
  updated: DailyLogEntry,
): DailyLogEntry[] {
  return entries.map((e) => (e.id === updated.id ? updated : e))
}

export function restoreLogEntryAtIndex(
  entries: DailyLogEntry[],
  entry: DailyLogEntry,
  index: number,
): DailyLogEntry[] {
  if (entries.some((e) => e.id === entry.id)) return entries
  const clamped = Math.max(0, Math.min(index, entries.length))
  return [...entries.slice(0, clamped), entry, ...entries.slice(clamped)]
}

/**
 * Per-entry revision coordinator so an older failed edit/move/delete for the
 * same entry ID cannot clobber a newer concurrent write for that same entry.
 */
let nextRevision = 1
const latestEntryRevisions = new Map<string, number>()

export function claimEntryMutationRevision(entryId: string): number {
  const rev = nextRevision++
  latestEntryRevisions.set(entryId, rev)
  return rev
}

export function isLatestEntryMutationRevision(entryId: string, revision: number): boolean {
  return latestEntryRevisions.get(entryId) === revision
}

export function resetEntryMutationRevisions(): void {
  latestEntryRevisions.clear()
}

export type OptimisticMutationResult<TResult> =
  | { ok: true; data: TResult }
  | { ok: false; error: unknown }

/**
 * Runs an optimistic mutation where `onSuccess` executes OUTSIDE the server
 * try/catch so a UI callback error never rolls back a committed server write.
 */
export async function runOptimisticMutation<TResult>(options: {
  applyOptimistic: () => void
  rollback: () => void
  execute: () => Promise<TResult>
  onSuccess?: (result: TResult) => void | Promise<void>
  onFailure?: (error: unknown) => void
}): Promise<OptimisticMutationResult<TResult>> {
  options.applyOptimistic()

  let data: TResult
  try {
    data = await options.execute()
  } catch (error) {
    options.rollback()
    options.onFailure?.(error)
    return { ok: false, error }
  }

  await options.onSuccess?.(data)
  return { ok: true, data }
}

/**
 * Executes a key-pinned optimistic ADD (food, meal, or water) for `targetDate`.
 * Safe across overlapping adds, date switches mid-request, and unloaded caches.
 */
export async function executeOptimisticLogAdd(options: {
  cache: SwrCacheLike
  mutate: SwrMutateLike
  targetDate: string
  optimisticEntry: DailyLogEntry
  execute: () => Promise<DailyLogEntry>
  onSuccess?: (confirmed: DailyLogEntry) => void
  onFailure?: (error: unknown) => void
}): Promise<OptimisticMutationResult<DailyLogEntry>> {
  const logKey = dailyLogKey(options.targetDate)
  const summaryKey = dailySummaryKey(options.targetDate)
  const tempId = options.optimisticEntry.id

  return runOptimisticMutation({
    applyOptimistic: () => {
      updateLoadedCache<DailyLogEntry[]>(options.cache, options.mutate, logKey, (current) =>
        appendLogEntry(current, options.optimisticEntry),
      )
      updateLoadedCache<DailySummary>(options.cache, options.mutate, summaryKey, (current) =>
        applyOptimisticSummaryAdd(current, options.optimisticEntry)!,
      )
    },
    rollback: () => {
      updateLoadedCache<DailyLogEntry[]>(options.cache, options.mutate, logKey, (current) =>
        removeLogEntryById(current, tempId),
      )
      updateLoadedCache<DailySummary>(options.cache, options.mutate, summaryKey, (current) =>
        removeOptimisticSummaryEntry(current, tempId)!,
      )
      revalidateCacheKey(options.mutate, logKey)
      revalidateCacheKey(options.mutate, summaryKey)
    },
    execute: options.execute,
    onSuccess: (confirmed) => {
      updateLoadedCache<DailyLogEntry[]>(options.cache, options.mutate, logKey, (current) =>
        replaceLogEntryById(current, tempId, confirmed),
      )
      updateLoadedCache<DailySummary>(options.cache, options.mutate, summaryKey, (current) =>
        replaceOptimisticSummaryEntry(current, tempId, confirmed)!,
      )
      revalidateCacheKey(options.mutate, logKey)
      revalidateCacheKey(options.mutate, summaryKey)
      options.onSuccess?.(confirmed)
    },
    onFailure: options.onFailure,
  })
}

/**
 * Executes a key-pinned optimistic EDIT for `entryId` on `targetDate`.
 */
export async function executeOptimisticLogEdit(options: {
  cache: SwrCacheLike
  mutate: SwrMutateLike
  targetDate: string
  entryId: string
  servings: number
  mealType: MealType
  execute: () => Promise<DailyLogEntry>
  onSuccess?: (confirmed: DailyLogEntry) => void
  onFailure?: (error: unknown) => void
}): Promise<OptimisticMutationResult<DailyLogEntry>> {
  const logKey = dailyLogKey(options.targetDate)
  const summaryKey = dailySummaryKey(options.targetDate)
  const revision = claimEntryMutationRevision(options.entryId)

  const cachedEntries = options.cache.get(logKey)?.data as DailyLogEntry[] | undefined
  const cachedSummary = options.cache.get(summaryKey)?.data as DailySummary | undefined
  const previousEntry =
    cachedEntries?.find((e) => e.id === options.entryId) ??
    cachedSummary?.entries.find((e) => e.id === options.entryId)

  const optimisticUpdated = previousEntry
    ? computeEditedEntry(previousEntry, options.servings, options.mealType)
    : null

  return runOptimisticMutation({
    applyOptimistic: () => {
      if (!optimisticUpdated) return
      updateLoadedCache<DailyLogEntry[]>(options.cache, options.mutate, logKey, (current) =>
        updateLogEntryInList(current, optimisticUpdated),
      )
      updateLoadedCache<DailySummary>(options.cache, options.mutate, summaryKey, (current) =>
        replaceOptimisticSummaryEntry(current, options.entryId, optimisticUpdated)!,
      )
    },
    rollback: () => {
      if (previousEntry && isLatestEntryMutationRevision(options.entryId, revision)) {
        updateLoadedCache<DailyLogEntry[]>(options.cache, options.mutate, logKey, (current) =>
          updateLogEntryInList(current, previousEntry),
        )
        updateLoadedCache<DailySummary>(options.cache, options.mutate, summaryKey, (current) =>
          replaceOptimisticSummaryEntry(current, options.entryId, previousEntry)!,
        )
      }
      revalidateCacheKey(options.mutate, logKey)
      revalidateCacheKey(options.mutate, summaryKey)
    },
    execute: options.execute,
    onSuccess: (confirmed) => {
      if (isLatestEntryMutationRevision(options.entryId, revision)) {
        updateLoadedCache<DailyLogEntry[]>(options.cache, options.mutate, logKey, (current) =>
          updateLogEntryInList(current, confirmed),
        )
        updateLoadedCache<DailySummary>(options.cache, options.mutate, summaryKey, (current) =>
          replaceOptimisticSummaryEntry(current, options.entryId, confirmed)!,
        )
      }
      revalidateCacheKey(options.mutate, logKey)
      revalidateCacheKey(options.mutate, summaryKey)
      options.onSuccess?.(confirmed)
    },
    onFailure: options.onFailure,
  })
}

/**
 * Executes a key-pinned optimistic MOVE for `entryId` on `targetDate`.
 */
export async function executeOptimisticLogMove(options: {
  cache: SwrCacheLike
  mutate: SwrMutateLike
  targetDate: string
  entryId: string
  targetMealType: MealType
  execute: () => Promise<DailyLogEntry>
  onSuccess?: (confirmed: DailyLogEntry) => void
  onFailure?: (error: unknown) => void
}): Promise<OptimisticMutationResult<DailyLogEntry>> {
  const logKey = dailyLogKey(options.targetDate)
  const summaryKey = dailySummaryKey(options.targetDate)
  const revision = claimEntryMutationRevision(options.entryId)

  const cachedEntries = options.cache.get(logKey)?.data as DailyLogEntry[] | undefined
  const cachedSummary = options.cache.get(summaryKey)?.data as DailySummary | undefined
  const previousEntry =
    cachedEntries?.find((e) => e.id === options.entryId) ??
    cachedSummary?.entries.find((e) => e.id === options.entryId)

  const optimisticMoved = previousEntry
    ? { ...previousEntry, meal_type: options.targetMealType }
    : null

  return runOptimisticMutation({
    applyOptimistic: () => {
      if (!optimisticMoved) return
      updateLoadedCache<DailyLogEntry[]>(options.cache, options.mutate, logKey, (current) =>
        updateLogEntryInList(current, optimisticMoved),
      )
      updateLoadedCache<DailySummary>(options.cache, options.mutate, summaryKey, (current) =>
        replaceOptimisticSummaryEntry(current, options.entryId, optimisticMoved)!,
      )
    },
    rollback: () => {
      if (previousEntry && isLatestEntryMutationRevision(options.entryId, revision)) {
        updateLoadedCache<DailyLogEntry[]>(options.cache, options.mutate, logKey, (current) =>
          updateLogEntryInList(current, previousEntry),
        )
        updateLoadedCache<DailySummary>(options.cache, options.mutate, summaryKey, (current) =>
          replaceOptimisticSummaryEntry(current, options.entryId, previousEntry)!,
        )
      }
      revalidateCacheKey(options.mutate, logKey)
      revalidateCacheKey(options.mutate, summaryKey)
    },
    execute: options.execute,
    onSuccess: (confirmed) => {
      if (isLatestEntryMutationRevision(options.entryId, revision)) {
        updateLoadedCache<DailyLogEntry[]>(options.cache, options.mutate, logKey, (current) =>
          updateLogEntryInList(current, confirmed),
        )
        updateLoadedCache<DailySummary>(options.cache, options.mutate, summaryKey, (current) =>
          replaceOptimisticSummaryEntry(current, options.entryId, confirmed)!,
        )
      }
      revalidateCacheKey(options.mutate, logKey)
      revalidateCacheKey(options.mutate, summaryKey)
      options.onSuccess?.(confirmed)
    },
    onFailure: options.onFailure,
  })
}

/**
 * Executes a key-pinned optimistic DELETE for `entry` on `targetDate`.
 */
export async function executeOptimisticLogDelete(options: {
  cache: SwrCacheLike
  mutate: SwrMutateLike
  targetDate: string
  entry: DailyLogEntry
  execute: () => Promise<unknown>
  onSuccess?: () => void
  onFailure?: (error: unknown) => void
}): Promise<OptimisticMutationResult<unknown>> {
  const logKey = dailyLogKey(options.targetDate)
  const summaryKey = dailySummaryKey(options.targetDate)
  const revision = claimEntryMutationRevision(options.entry.id)

  const cachedEntries = options.cache.get(logKey)?.data as DailyLogEntry[] | undefined
  const previousIndex = cachedEntries ? cachedEntries.findIndex((e) => e.id === options.entry.id) : -1

  return runOptimisticMutation({
    applyOptimistic: () => {
      updateLoadedCache<DailyLogEntry[]>(options.cache, options.mutate, logKey, (current) =>
        removeLogEntryById(current, options.entry.id),
      )
      updateLoadedCache<DailySummary>(options.cache, options.mutate, summaryKey, (current) =>
        removeOptimisticSummaryEntry(current, options.entry.id)!,
      )
    },
    rollback: () => {
      if (isLatestEntryMutationRevision(options.entry.id, revision)) {
        updateLoadedCache<DailyLogEntry[]>(options.cache, options.mutate, logKey, (current) =>
          restoreLogEntryAtIndex(
            current,
            options.entry,
            previousIndex >= 0 ? previousIndex : current.length,
          ),
        )
        updateLoadedCache<DailySummary>(options.cache, options.mutate, summaryKey, (current) =>
          applyOptimisticSummaryAdd(current, options.entry)!,
        )
      }
      revalidateCacheKey(options.mutate, logKey)
      revalidateCacheKey(options.mutate, summaryKey)
    },
    execute: options.execute,
    onSuccess: () => {
      revalidateCacheKey(options.mutate, logKey)
      revalidateCacheKey(options.mutate, summaryKey)
      options.onSuccess?.()
    },
    onFailure: options.onFailure,
  })
}
