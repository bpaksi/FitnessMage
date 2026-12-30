import { describe, expect, it } from 'vitest'
import { summarizeDays } from '@/components/shared/target-bar-chart'
import { foodLabel, percentOfTarget } from '@/lib/utils/nutrition-format'

describe('percentOfTarget', () => {
  it.each([
    [2100, 2100, 100],
    [2100.4, 2100, 101],
    [2099.6, 2100, 99],
    [29, 100, 29],
    [140, 70, 200],
    [5, 0, null],
  ])('%d of %d is %s', (current, target, expected) => {
    expect(percentOfTarget(current, target)).toBe(expected)
  })
})

describe('summarizeDays', () => {
  it('leaves unlogged and unfinished days out of the average', () => {
    const summary = summarizeDays(
      [
        { label: 'Mon', value: 100 },
        { label: 'Tue', value: null },
        { label: 'Wed', value: 10, inProgress: true },
      ],
      100,
      'g'
    )
    expect(summary).toBe(
      '2 of 3 days logged. Average 100g a completed logged day, 100% of the 100g target. 0 days above target.'
    )
  })

  it('says nothing was logged', () => {
    expect(summarizeDays([{ label: 'Mon', value: null }], 100, 'g')).toBe('Nothing logged in this period.')
  })
})

describe('foodLabel', () => {
  it('always gives a serving context', () => {
    expect(foodLabel('Apple', '1 medium')).toBe('Apple (1 medium)')
    expect(foodLabel('Apple', null)).toBe('Apple (serving not specified)')
  })
})

describe('percentOfTarget with tenths', () => {
  it.each([
    [9.2, 20, 46],
    [18.9, 70, 27],
    [71.4, 70, 102],
    [2.3, 230, 1],
  ])('shows %s of %s as %s%%', (current, target, percent) => {
    expect(percentOfTarget(current, target)).toBe(percent)
  })
})


describe('percentOfTarget with tenths', () => {
  it.each([
    [9.2, 20, 46],
    [18.9, 70, 27],
    [71.4, 70, 102],
    [2.3, 230, 1],
  ])('shows %d of %d as %d%%', (current, target, percent) => {
    expect(percentOfTarget(current, target)).toBe(percent)
  })
})

describe('summarizeDays average', () => {
  it('keeps the tenth that puts it above target', () => {
    expect(summarizeDays([{ label: 'Mon', value: 70.4 }], 70, 'g')).toContain('Average 70.4g')
  })
})
