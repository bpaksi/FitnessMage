import { describe, expect, it } from 'vitest'

import { makeFood } from '@/test/fixtures/food'
import type { MacroSnapshot } from '@/lib/types/log'
import { calculateMacros } from './macro-calc'

const food = makeFood({ calories: 165, protein: 31, carbs: 3.5, fat: 3.6 })

describe('calculateMacros', () => {
  it.each<{ servings: number; expected: MacroSnapshot }>([
    { servings: 0, expected: { calories: 0, protein: 0, carbs: 0, fat: 0 } },
    { servings: 1, expected: { calories: 165, protein: 31, carbs: 3.5, fat: 3.6 } },
    { servings: 3, expected: { calories: 495, protein: 93, carbs: 10.5, fat: 10.8 } },
    { servings: 0.5, expected: { calories: 82.5, protein: 15.5, carbs: 1.75, fat: 1.8 } },
    { servings: 1.5, expected: { calories: 247.5, protein: 46.5, carbs: 5.25, fat: 5.4 } },
    // Repeating decimals are rounded to two places
    { servings: 1 / 3, expected: { calories: 55, protein: 10.33, carbs: 1.17, fat: 1.2 } },
  ])('scales macros for $servings servings', ({ servings, expected }) => {
    expect(calculateMacros(food, servings)).toEqual(expected)
  })
})
