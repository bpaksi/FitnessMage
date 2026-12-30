import { describe, expect, it } from 'vitest'
import { DIET_PRESETS } from '@/lib/constants/diet-presets'
import { calculatePersonalizedGoals } from './goal-calculator'

function goalsFor(id: string) {
  const preset = DIET_PRESETS.find((p) => p.id === id)!
  return calculatePersonalizedGoals(175, 'imperial', 'male', preset.ratio, preset.proteinPerLb)
}

describe('macro calculator', () => {
  it('sets protein from body weight', () => {
    expect(goalsFor('low-carb')).toMatchObject({ calories: 2625, protein: 175, carbs: 105, fat: 167 })
    expect(goalsFor('keto').protein).toBe(140)
    expect(goalsFor('high-protein').protein).toBe(210)
  })

  it('keeps Zone at 30% protein', () => {
    expect(goalsFor('zone').protein).toBe(197)
  })

  it('accounts for every calorie in each diet', () => {
    for (const { id } of DIET_PRESETS) {
      const g = goalsFor(id)
      expect(Math.abs(g.protein * 4 + g.carbs * 4 + g.fat * 9 - g.calories)).toBeLessThanOrEqual(4)
    }
  })
})
