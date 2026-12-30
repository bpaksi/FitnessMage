import { describe, expect, it } from 'vitest'

import { getLocalCalendarDate, getWeekDates } from './calendar-date'
import { getDateRange } from './date-range'

describe('getDateRange', () => {
  it('agrees with Today and Week for late evening writes west of UTC', () => {
    // Sunday 2026-03-15 22:30 EDT in New York = Monday 2026-03-16 02:30 UTC
    const lateSundayDinner = new Date('2026-03-16T02:30:00Z')
    const localToday = getLocalCalendarDate(lateSundayDinner, 'America/New_York')
    expect(localToday).toBe('2026-03-15')

    // Under Monday start, Sunday belongs to the week 2026-03-09 .. 2026-03-15
    const mondayWeek = getWeekDates(localToday, 'monday')
    const mondayReport = getDateRange('this_week', 'monday', localToday)
    expect(mondayReport).toEqual({ start: '2026-03-09', end: '2026-03-15' })
    expect(mondayReport).toEqual({ start: mondayWeek[0], end: mondayWeek[6] })
    expect(mondayReport.start <= localToday && localToday <= mondayReport.end).toBe(true)

    // Under Sunday start, Sunday starts the week 2026-03-15 .. 2026-03-21
    const sundayWeek = getWeekDates(localToday, 'sunday')
    const sundayReport = getDateRange('this_week', 'sunday', localToday)
    expect(sundayReport).toEqual({ start: '2026-03-15', end: '2026-03-21' })
    expect(sundayReport).toEqual({ start: sundayWeek[0], end: sundayWeek[6] })
  })

  it('agrees with Today and Week for early morning and evening writes east of UTC', () => {
    // Monday 2026-03-16 00:30 JST in Tokyo = Sunday 2026-03-15 15:30 UTC
    const earlyMondayTokyo = new Date('2026-03-15T15:30:00Z')
    const localToday = getLocalCalendarDate(earlyMondayTokyo, 'Asia/Tokyo')
    expect(localToday).toBe('2026-03-16')

    expect(getDateRange('this_week', 'monday', localToday)).toEqual({
      start: '2026-03-16',
      end: '2026-03-22',
    })
    expect(getDateRange('this_week', 'sunday', localToday)).toEqual({
      start: '2026-03-15',
      end: '2026-03-21',
    })
  })

  it('computes this_month starting on day 01 (never the previous month end)', () => {
    expect(getDateRange('this_month', 'monday', '2026-03-01')).toEqual({
      start: '2026-03-01',
      end: '2026-03-01',
    })
    expect(getDateRange('this_month', 'monday', '2026-03-31')).toEqual({
      start: '2026-03-01',
      end: '2026-03-31',
    })
    expect(getDateRange('this_month', 'sunday', '2024-02-29')).toEqual({
      start: '2024-02-01',
      end: '2024-02-29',
    })
  })

  it('computes last_week and last_30_days across year, month, and DST boundaries', () => {
    // Year boundary: 2027-01-01 is Friday
    expect(getDateRange('this_week', 'monday', '2027-01-01')).toEqual({
      start: '2026-12-28',
      end: '2027-01-03',
    })
    expect(getDateRange('last_week', 'monday', '2027-01-01')).toEqual({
      start: '2026-12-21',
      end: '2026-12-27',
    })
    expect(getDateRange('last_week', 'sunday', '2027-01-01')).toEqual({
      start: '2026-12-20',
      end: '2026-12-26',
    })
    expect(getDateRange('last_30_days', 'monday', '2027-01-01')).toEqual({
      start: '2026-12-03',
      end: '2027-01-01',
    })

    // Spring-forward week (US 2026-03-08) and fall-back week (US 2026-11-01)
    expect(getDateRange('this_week', 'sunday', '2026-03-08')).toEqual({
      start: '2026-03-08',
      end: '2026-03-14',
    })
    expect(getDateRange('last_week', 'sunday', '2026-03-08')).toEqual({
      start: '2026-03-01',
      end: '2026-03-07',
    })
    expect(getDateRange('this_week', 'monday', '2026-11-01')).toEqual({
      start: '2026-10-26',
      end: '2026-11-01',
    })
    expect(getDateRange('last_30_days', 'monday', '2026-03-15')).toEqual({
      start: '2026-02-14',
      end: '2026-03-15',
    })
  })
})
