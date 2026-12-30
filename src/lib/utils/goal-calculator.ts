import type { BiologicalSex, MacroRatio } from '@/lib/types/calculator'
import type { MacroGoals } from '@/lib/types/settings'
import type { Units } from '@/lib/types/settings'

const CALORIES_PER_GRAM_PROTEIN = 4
const CALORIES_PER_GRAM_CARBS = 4
const CALORIES_PER_GRAM_FAT = 9

export function toLbs(weight: number, units: Units): number {
  return units === 'imperial' ? weight : Math.round(weight * 2.20462)
}

export const CALORIES_PER_LB: Record<BiologicalSex, number> = { male: 15, female: 13 }

export function estimateCalories(weightLbs: number, sex: BiologicalSex): number {
  return Math.round(weightLbs * CALORIES_PER_LB[sex])
}

/** Protein from body weight (or a calorie share), carbs as a calorie share, fat the rest. */
export function distributeCalories(
  calories: number,
  weightLbs: number,
  ratio: MacroRatio,
  proteinPerLb?: number
): MacroGoals {
  const protein = Math.round(
    proteinPerLb === undefined
      ? (calories * ratio.protein) / CALORIES_PER_GRAM_PROTEIN
      : weightLbs * proteinPerLb
  )
  const carbs = Math.round((calories * ratio.carbs) / CALORIES_PER_GRAM_CARBS)
  const fatCalories =
    calories - protein * CALORIES_PER_GRAM_PROTEIN - carbs * CALORIES_PER_GRAM_CARBS
  return {
    calories,
    protein,
    carbs,
    fat: Math.max(0, Math.round(fatCalories / CALORIES_PER_GRAM_FAT)),
    water: 8,
  }
}

export function calculatePersonalizedGoals(
  weight: number,
  units: Units,
  sex: BiologicalSex,
  ratio: MacroRatio,
  proteinPerLb?: number
): MacroGoals {
  const weightLbs = toLbs(weight, units)
  const calories = estimateCalories(weightLbs, sex)
  return distributeCalories(calories, weightLbs, ratio, proteinPerLb)
}
