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

/**
 * Recomputes summary totals directly from `entries` using the exact same
 * rounding rules as `/api/log/daily`, avoiding incremental rounding drift
 * across optimistic edits and rollbacks.
 */
export function recomputeSummaryTotals(entries: DailyLogEntry[]): DailySummary['totals'] {
  let calories = 0
  let protein = 0
  let carbs = 0
  let fat = 0
  let water = 0

  for (const entry of entries) {
    calories += Number(entry.calories)
    protein += Number(entry.protein)
    carbs += Number(entry.carbs)
    fat += Number(entry.fat)
    if (isWaterEntry(entry)) {
      water += Number(entry.servings)
    }
  }

  return {
    calories: Math.max(0, Math.round(calories)),
    protein: Math.max(0, round1(protein)),
    carbs: Math.max(0, round1(carbs)),
    fat: Math.max(0, round1(fat)),
    water: Math.max(0, round1(water)),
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

/**
 * Replaces `targetId` with `replacement` while deduplicating if `replacement.id`
 * is already present (e.g. after background revalidation pulled a committed write
 * whose original response was lost before Retry).
 */
export function replaceLogEntryById(
  current: DailyLogEntry[],
  targetId: string,
  replacement: DailyLogEntry,
): DailyLogEntry[] {
  const alreadyHasReplacement =
    targetId !== replacement.id && current.some((e) => e.id === replacement.id)

  if (alreadyHasReplacement) {
    return current
      .filter((e) => e.id !== targetId)
      .map((e) => (e.id === replacement.id ? replacement : e))
  }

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
  const nextEntries = [...summary.entries, entry]
  return {
    ...summary,
    entries: nextEntries,
    totals: recomputeSummaryTotals(nextEntries),
  }
}

export function removeOptimisticSummaryEntry(
  summary: DailySummary | undefined,
  entryId: string,
): DailySummary | undefined {
  if (!summary) return undefined
  if (!summary.entries.some((e) => e.id === entryId)) return summary
  const nextEntries = summary.entries.filter((e) => e.id !== entryId)
  return {
    ...summary,
    entries: nextEntries,
    totals: recomputeSummaryTotals(nextEntries),
  }
}

export function replaceOptimisticSummaryEntry(
  summary: DailySummary | undefined,
  targetId: string,
  replacement: DailyLogEntry,
): DailySummary | undefined {
  if (!summary) return undefined
  const nextEntries = replaceLogEntryById(summary.entries, targetId, replacement)
  return {
    ...summary,
    entries: nextEntries,
    totals: recomputeSummaryTotals(nextEntries),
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
 * Per-entry mutation coordinator:
 * - Tracks the latest revision token per entry ID so older failures never clobber newer writes.
 * - Preserves the true last CONFIRMED entry snapshot across overlapping in-flight edits so
 *   even if two concurrent edits to the same entry both fail, rollback restores the last
 *   confirmed server entry rather than an unconfirmed intermediate optimistic state.
 */
let nextRevision = 1
const latestEntryRevisions = new Map<string, number>()
const confirmedEntrySnapshots = new Map<string, DailyLogEntry>()
const inFlightEntryCounts = new Map<string, number>()

export function claimEntryMutationRevision(
  entryId: string,
  currentCachedEntry?: DailyLogEntry,
): number {
  const rev = nextRevision++
  latestEntryRevisions.set(entryId, rev)
  const count = inFlightEntryCounts.get(entryId) ?? 0
  if (count === 0 && currentCachedEntry) {
    confirmedEntrySnapshots.set(entryId, currentCachedEntry)
  }
  inFlightEntryCounts.set(entryId, count + 1)
  return rev
}

export function isLatestEntryMutationRevision(entryId: string, revision: number): boolean {
  return latestEntryRevisions.get(entryId) === revision
}

function getConfirmedEntrySnapshot(entryId: string): DailyLogEntry | undefined {
  return confirmedEntrySnapshots.get(entryId)
}

function releaseEntryMutation(entryId: string, confirmedReplacement?: DailyLogEntry): void {
  if (confirmedReplacement) {
    confirmedEntrySnapshots.set(entryId, confirmedReplacement)
  }
  const remaining = Math.max(0, (inFlightEntryCounts.get(entryId) ?? 1) - 1)
  if (remaining === 0) {
    inFlightEntryCounts.delete(entryId)
    confirmedEntrySnapshots.delete(entryId)
  } else {
    inFlightEntryCounts.set(entryId, remaining)
  }
}

export function resetEntryMutationRevisions(): void {
  latestEntryRevisions.clear()
  confirmedEntrySnapshots.clear()
  inFlightEntryCounts.clear()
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
 * Safe across overlapping adds, date switches mid-request, idempotent retries, and unloaded caches.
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

  const cachedEntries = options.cache.get(logKey)?.data as DailyLogEntry[] | undefined
  const cachedSummary = options.cache.get(summaryKey)?.data as DailySummary | undefined
  const currentEntry =
    cachedEntries?.find((e) => e.id === options.entryId) ??
    cachedSummary?.entries.find((e) => e.id === options.entryId)

  const revision = claimEntryMutationRevision(options.entryId, currentEntry)
  const confirmedBase = getConfirmedEntrySnapshot(options.entryId) ?? currentEntry

  const optimisticUpdated = confirmedBase
    ? computeEditedEntry(confirmedBase, options.servings, options.mealType)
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
      const confirmedSnapshot = getConfirmedEntrySnapshot(options.entryId) ?? confirmedBase
      const isLatest = isLatestEntryMutationRevision(options.entryId, revision)
      releaseEntryMutation(options.entryId)

      if (confirmedSnapshot && isLatest) {
        updateLoadedCache<DailyLogEntry[]>(options.cache, options.mutate, logKey, (current) =>
          updateLogEntryInList(current, confirmedSnapshot),
        )
        updateLoadedCache<DailySummary>(options.cache, options.mutate, summaryKey, (current) =>
          replaceOptimisticSummaryEntry(current, options.entryId, confirmedSnapshot)!,
        )
      }
      revalidateCacheKey(options.mutate, logKey)
      revalidateCacheKey(options.mutate, summaryKey)
    },
    execute: options.execute,
    onSuccess: (confirmed) => {
      const isLatest = isLatestEntryMutationRevision(options.entryId, revision)
      releaseEntryMutation(options.entryId, isLatest ? confirmed : undefined)

      if (isLatest) {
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

  const cachedEntries = options.cache.get(logKey)?.data as DailyLogEntry[] | undefined
  const cachedSummary = options.cache.get(summaryKey)?.data as DailySummary | undefined
  const currentEntry =
    cachedEntries?.find((e) => e.id === options.entryId) ??
    cachedSummary?.entries.find((e) => e.id === options.entryId)

  const revision = claimEntryMutationRevision(options.entryId, currentEntry)
  const confirmedBase = getConfirmedEntrySnapshot(options.entryId) ?? currentEntry

  const optimisticMoved = confirmedBase
    ? { ...confirmedBase, meal_type: options.targetMealType }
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
      const confirmedSnapshot = getConfirmedEntrySnapshot(options.entryId) ?? confirmedBase
      const isLatest = isLatestEntryMutationRevision(options.entryId, revision)
      releaseEntryMutation(options.entryId)

      if (confirmedSnapshot && isLatest) {
        updateLoadedCache<DailyLogEntry[]>(options.cache, options.mutate, logKey, (current) =>
          updateLogEntryInList(current, confirmedSnapshot),
        )
        updateLoadedCache<DailySummary>(options.cache, options.mutate, summaryKey, (current) =>
          replaceOptimisticSummaryEntry(current, options.entryId, confirmedSnapshot)!,
        )
      }
      revalidateCacheKey(options.mutate, logKey)
      revalidateCacheKey(options.mutate, summaryKey)
    },
    execute: options.execute,
    onSuccess: (confirmed) => {
      const isLatest = isLatestEntryMutationRevision(options.entryId, revision)
      releaseEntryMutation(options.entryId, isLatest ? confirmed : undefined)

      if (isLatest) {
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
  const revision = claimEntryMutationRevision(options.entry.id, options.entry)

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
      const confirmedSnapshot = getConfirmedEntrySnapshot(options.entry.id) ?? options.entry
      const isLatest = isLatestEntryMutationRevision(options.entry.id, revision)
      releaseEntryMutation(options.entry.id)

      if (isLatest) {
        updateLoadedCache<DailyLogEntry[]>(options.cache, options.mutate, logKey, (current) =>
          restoreLogEntryAtIndex(
            current,
            confirmedSnapshot,
            previousIndex >= 0 ? previousIndex : current.length,
          ),
        )
        updateLoadedCache<DailySummary>(options.cache, options.mutate, summaryKey, (current) =>
          applyOptimisticSummaryAdd(current, confirmedSnapshot)!,
        )
      }
      revalidateCacheKey(options.mutate, logKey)
      revalidateCacheKey(options.mutate, summaryKey)
    },
    execute: options.execute,
    onSuccess: () => {
      releaseEntryMutation(options.entry.id)
      revalidateCacheKey(options.mutate, logKey)
      revalidateCacheKey(options.mutate, summaryKey)
      options.onSuccess?.()
    },
    onFailure: options.onFailure,
  })
}
