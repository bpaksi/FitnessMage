import { describe, expect, it } from 'vitest'

import {
  amountToServings,
  formatAmount,
  parseServingSize,
  servingsToAmount,
  type ServingSizeResult,
} from './serving-size'

const parsed = (quantity: number, unit: string): ServingSizeResult => ({
  quantity,
  unit,
  parseable: true,
})

describe('parseServingSize', () => {
  it.each<{ raw: string; expected: ServingSizeResult }>([
    { raw: '100 g', expected: parsed(100, 'g') },
    { raw: '4oz', expected: parsed(4, 'oz') },
    { raw: '8 fl oz', expected: parsed(8, 'fl oz') },
    { raw: '1.5 scoops', expected: parsed(1.5, 'scoops') },
    { raw: '1/2 cup', expected: parsed(0.5, 'cup') },
    { raw: '2/3 cup', expected: parsed(2 / 3, 'cup') },
    { raw: '1 Cup (240ml)', expected: parsed(1, 'cup') },
  ])('parses $raw', ({ raw, expected }) => {
    expect(parseServingSize(raw)).toEqual(expected)
  })

  it.each([null, undefined, '', '(240ml)', 'a handful', '0 g'])(
    'reports %j as unparseable',
    (raw) => {
      expect(parseServingSize(raw)).toEqual({ parseable: false })
    },
  )
})

describe('amount and servings conversion', () => {
  it.each<{ amount: number; base: number; servings: number }>([
    { amount: 8, base: 4, servings: 2 },
    { amount: 6, base: 4, servings: 1.5 },
    { amount: 25, base: 100, servings: 0.25 },
    { amount: 0.25, base: 0.5, servings: 0.5 },
  ])('converts $amount of a $base base to $servings servings and back', ({ amount, base, servings }) => {
    expect(amountToServings(amount, base)).toBe(servings)
    expect(servingsToAmount(servings, base)).toBe(amount)
  })

  it('falls back to one serving when the base quantity is not positive', () => {
    expect(amountToServings(5, 0)).toBe(1)
  })
})

describe('formatAmount', () => {
  it.each<{ amount: number; expected: string }>([
    { amount: 6, expected: '6 oz' },
    { amount: 6.4, expected: '6.4 oz' },
    { amount: 1 / 3, expected: '0.33 oz' },
  ])('formats $amount as $expected', ({ amount, expected }) => {
    expect(formatAmount(amount, 'oz')).toBe(expected)
  })
})
