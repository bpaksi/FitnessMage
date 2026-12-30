import type { MacroSnapshot } from '@/lib/types/log'

/** A log entry's nutrition, with the snapshot it was created with when known. */
export interface ScalableEntry extends MacroSnapshot {
  servings: number
  base_servings?: number | null
  base_calories?: number | null
  base_protein?: number | null
  base_carbs?: number | null
  base_fat?: number | null
}

/**
 * Nutrition for `servings` of a logged entry, scaled from its original snapshot
 * (not from the current food or recipe, and not from an earlier edit).
 */
export function scaleLogEntry(entry: ScalableEntry, servings: number): MacroSnapshot {
  const baseServings = Number(entry.base_servings ?? entry.servings)
  const ratio = baseServings > 0 ? servings / baseServings : 1
  const scale = (base: number | null | undefined, current: number) =>
    Math.round(Number(base ?? current) * ratio * 100) / 100

  return {
    calories: scale(entry.base_calories, entry.calories),
    protein: scale(entry.base_protein, entry.protein),
    carbs: scale(entry.base_carbs, entry.carbs),
    fat: scale(entry.base_fat, entry.fat),
  }
}
