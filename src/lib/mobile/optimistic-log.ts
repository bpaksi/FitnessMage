import type { DailyLogEntry, DailySummary, MealType } from '@/lib/types/log'

function round1(value: number): number {
  return Math.round(value * 10) / 10
}

function isWaterEntry(entry: DailyLogEntry): boolean {
  return Boolean(entry.food_id && entry.food?.name === 'Water')
}

export function applyOptimisticSummaryAdd(
  summary: DailySummary | undefined,
  entry: DailyLogEntry,
): DailySummary | undefined {
  if (!summary) return undefined
  const waterDelta = isWaterEntry(entry) ? Number(entry.servings) : 0
  return {
    ...summary,
    entries: [...summary.entries, entry],
    totals: {
      calories: Math.round(summary.totals.calories + Number(entry.calories)),
      protein: round1(summary.totals.protein + Number(entry.protein)),
      carbs: round1(summary.totals.carbs + Number(entry.carbs)),
      fat: round1(summary.totals.fat + Number(entry.fat)),
      water: round1(summary.totals.water + waterDelta),
    },
  }
}

export function applyOptimisticEntryEdit(
  entries: DailyLogEntry[],
  summary: DailySummary | undefined,
  id: string,
  servings: number,
  mealType: MealType,
): { nextEntries: DailyLogEntry[]; nextSummary: DailySummary | undefined } {
  const existing = entries.find((e) => e.id === id)
  if (!existing) {
    return { nextEntries: entries, nextSummary: summary }
  }

  const ratio = existing.servings > 0 ? servings / existing.servings : 1
  const updatedEntry: DailyLogEntry = {
    ...existing,
    servings,
    meal_type: mealType,
    calories: Math.round(Number(existing.calories) * ratio * 100) / 100,
    protein: Math.round(Number(existing.protein) * ratio * 100) / 100,
    carbs: Math.round(Number(existing.carbs) * ratio * 100) / 100,
    fat: Math.round(Number(existing.fat) * ratio * 100) / 100,
  }

  const nextEntries = entries.map((e) => (e.id === id ? updatedEntry : e))

  if (!summary) {
    return { nextEntries, nextSummary: undefined }
  }

  const calDelta = Number(updatedEntry.calories) - Number(existing.calories)
  const proteinDelta = Number(updatedEntry.protein) - Number(existing.protein)
  const carbsDelta = Number(updatedEntry.carbs) - Number(existing.carbs)
  const fatDelta = Number(updatedEntry.fat) - Number(existing.fat)
  const waterDelta = isWaterEntry(existing) ? servings - Number(existing.servings) : 0

  const nextSummary: DailySummary = {
    ...summary,
    entries: summary.entries.map((e) => (e.id === id ? updatedEntry : e)),
    totals: {
      calories: Math.max(0, Math.round(summary.totals.calories + calDelta)),
      protein: Math.max(0, round1(summary.totals.protein + proteinDelta)),
      carbs: Math.max(0, round1(summary.totals.carbs + carbsDelta)),
      fat: Math.max(0, round1(summary.totals.fat + fatDelta)),
      water: Math.max(0, round1(summary.totals.water + waterDelta)),
    },
  }

  return { nextEntries, nextSummary }
}

export function applyOptimisticEntryMove(
  entries: DailyLogEntry[],
  summary: DailySummary | undefined,
  id: string,
  targetMealType: MealType,
): { nextEntries: DailyLogEntry[]; nextSummary: DailySummary | undefined } {
  const nextEntries = entries.map((e) => (e.id === id ? { ...e, meal_type: targetMealType } : e))
  const nextSummary = summary
    ? {
        ...summary,
        entries: summary.entries.map((e) => (e.id === id ? { ...e, meal_type: targetMealType } : e)),
      }
    : undefined

  return { nextEntries, nextSummary }
}

export function applyOptimisticEntryDelete(
  entries: DailyLogEntry[],
  summary: DailySummary | undefined,
  entry: DailyLogEntry,
): { nextEntries: DailyLogEntry[]; nextSummary: DailySummary | undefined } {
  const nextEntries = entries.filter((e) => e.id !== entry.id)

  if (!summary) {
    return { nextEntries, nextSummary: undefined }
  }

  const waterDelta = isWaterEntry(entry) ? Number(entry.servings) : 0
  const nextSummary: DailySummary = {
    ...summary,
    entries: summary.entries.filter((e) => e.id !== entry.id),
    totals: {
      calories: Math.max(0, Math.round(summary.totals.calories - Number(entry.calories))),
      protein: Math.max(0, round1(summary.totals.protein - Number(entry.protein))),
      carbs: Math.max(0, round1(summary.totals.carbs - Number(entry.carbs))),
      fat: Math.max(0, round1(summary.totals.fat - Number(entry.fat))),
      water: Math.max(0, round1(summary.totals.water - waterDelta)),
    },
  }

  return { nextEntries, nextSummary }
}

export type OptimisticMutationResult<TResult> =
  | { ok: true; data: TResult }
  | { ok: false; error: unknown }

export async function runOptimisticMutation<TResult>(options: {
  applyOptimistic: () => void
  rollback: () => void
  execute: () => Promise<TResult>
  onSuccess?: (result: TResult) => void | Promise<void>
  onFailure?: (error: unknown) => void
}): Promise<OptimisticMutationResult<TResult>> {
  options.applyOptimistic()

  try {
    const data = await options.execute()
    await options.onSuccess?.(data)
    return { ok: true, data }
  } catch (error) {
    options.rollback()
    options.onFailure?.(error)
    return { ok: false, error }
  }
}
