import { describe, expect, it } from 'vitest'

import { getMealTypeForTime } from './meal-time'

describe('getMealTypeForTime', () => {
  it('classifies explicit HH:MM times using default boundaries', () => {
    expect(getMealTypeForTime('06:00')).toBe('breakfast')
    expect(getMealTypeForTime('09:59')).toBe('breakfast')
    expect(getMealTypeForTime('10:00')).toBe('snack')
    expect(getMealTypeForTime('12:30')).toBe('lunch')
    expect(getMealTypeForTime('18:45')).toBe('dinner')
    expect(getMealTypeForTime('21:00')).toBe('snack')
    expect(getMealTypeForTime('00:00')).toBe('snack')
  })

  it('uses the client timezone rather than UTC when resolving default meal type', () => {
    // 2026-03-15 19:30 EDT in New York = 23:30 UTC (snack in UTC, dinner in NY)
    const nyDinner = new Date('2026-03-15T23:30:00Z')
    expect(getMealTypeForTime(undefined, undefined, { now: nyDinner, timeZone: 'America/New_York' })).toBe(
      'dinner',
    )
    expect(getMealTypeForTime(undefined, undefined, { now: nyDinner, timeZone: 'UTC' })).toBe(
      'snack',
    )

    // 2026-03-16 08:30 JST in Tokyo = 2026-03-15 23:30 UTC (breakfast in Tokyo)
    expect(getMealTypeForTime(undefined, undefined, { now: nyDinner, timeZone: 'Asia/Tokyo' })).toBe(
      'breakfast',
    )
  })

  it('respects custom meal boundaries and DST clock shifts', () => {
    const customBoundaries = {
      breakfast: { start: '05:00', end: '11:00' },
      lunch: { start: '11:00', end: '16:00' },
      dinner: { start: '16:00', end: '23:00' },
    }

    // 2026-03-08 (US spring forward): 22:30 EDT = 2026-03-09 02:30 UTC -> still dinner under custom bounds
    const lateDstDinner = new Date('2026-03-09T02:30:00Z')
    expect(
      getMealTypeForTime(undefined, customBoundaries, {
        now: lateDstDinner,
        timeZone: 'America/New_York',
      }),
    ).toBe('dinner')

    // 2026-11-01 (US fall back): 22:30 EST = 2026-11-02 03:30 UTC -> still dinner
    const fallBackDinner = new Date('2026-11-02T03:30:00Z')
    expect(
      getMealTypeForTime(undefined, customBoundaries, {
        now: fallBackDinner,
        timeZone: 'America/New_York',
      }),
    ).toBe('dinner')
  })
})
