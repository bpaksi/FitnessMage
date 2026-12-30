import { describe, expect, it } from 'vitest'
import { catalogFoodSchema, searchTermSchema, toCatalogFood } from './schema'

describe('toCatalogFood', () => {
  it('drops junk provider values instead of rejecting the food', () => {
    const food = toCatalogFood({
      name: 'x'.repeat(900),
      brand: '  ',
      serving_size: '',
      calories: -5,
      protein: Number.NaN,
      carbs: '12',
      fat: 3,
      sodium: -1,
      source: 'openfoodfacts',
      user_id: 'someone',
      pending_contribution: true,
    })

    expect(catalogFoodSchema.safeParse(food).success).toBe(true)
    expect(food).toMatchObject({
      brand: null,
      serving_size: '1 serving',
      calories: 0,
      protein: 0,
      carbs: 0,
      fat: 3,
      sodium: null,
    })
    expect(food?.name).toHaveLength(500)
    expect(food).not.toHaveProperty('user_id')
    expect(food).not.toHaveProperty('pending_contribution')
  })

  it('refuses a source that is not an external provider', () => {
    expect(toCatalogFood({ name: 'x', source: 'manual' })).toBeNull()
  })
})

describe('searchTermSchema', () => {
  it('keeps punctuation and trims whitespace', () => {
    expect(searchTermSchema.parse('  M&M\'s (100%), "dark" ')).toBe('M&M\'s (100%), "dark"')
  })

  it('rejects over-long input and NUL bytes', () => {
    expect(searchTermSchema.safeParse('a'.repeat(101)).success).toBe(false)
    expect(searchTermSchema.safeParse('a\0b').success).toBe(false)
  })
})
