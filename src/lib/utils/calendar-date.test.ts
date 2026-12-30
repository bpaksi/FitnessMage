import { describe, expect, it } from 'vitest'

import {
  addCalendarDays,
  createCalendarSelectionState,
  DEFAULT_SERVER_TIMEZONE,
  formatCalendarDateLabel,
  formatRelativeCalendarDate,
  getDayOfMonth,
  getDayOfWeek,
  getLocalCalendarDate,
  getLocalTimeHHMM,
  getMonthStart,
  getWeekDates,
  isValidCalendarDate,
  isValidTimeZone,
  reconcileCalendarDateOnResume,
  resolveCalendarDateForRequest,
  resolveRequestTimeZone,
  selectCalendarDate,
  stepReviewedWeekDate,
  TIMEZONE_HEADER,
} from './calendar-date'

describe('calendar-date validation and civil arithmetic', () => {
  it('validates real calendar dates and rejects impossible ones', () => {
    expect(isValidCalendarDate('2026-03-15')).toBe(true)
    expect(isValidCalendarDate('2024-02-29')).toBe(true) // leap year
    expect(isValidCalendarDate('2026-02-29')).toBe(false) // non-leap year
    expect(isValidCalendarDate('2026-04-31')).toBe(false)
    expect(isValidCalendarDate('2026-13-01')).toBe(false)
    expect(isValidCalendarDate('2026-00-10')).toBe(false)
    expect(isValidCalendarDate('2026-3-5')).toBe(false)
    expect(isValidCalendarDate('2026-03-15T12:00:00Z')).toBe(false)
    expect(isValidCalendarDate('')).toBe(false)
    expect(isValidCalendarDate(null)).toBe(false)
  })

  it('handles month, leap-year, and year boundaries in addCalendarDays', () => {
    // Non-leap February
    expect(addCalendarDays('2026-02-28', 1)).toBe('2026-03-01')
    expect(addCalendarDays('2026-03-01', -1)).toBe('2026-02-28')

    // Leap February
    expect(addCalendarDays('2024-02-28', 1)).toBe('2024-02-29')
    expect(addCalendarDays('2024-02-29', 1)).toBe('2024-03-01')
    expect(addCalendarDays('2024-03-01', -1)).toBe('2024-02-29')

    // Month ends (30 vs 31 days)
    expect(addCalendarDays('2026-01-31', 1)).toBe('2026-02-01')
    expect(addCalendarDays('2026-03-31', 1)).toBe('2026-04-01')
    expect(addCalendarDays('2026-04-30', 1)).toBe('2026-05-01')

    // Year rollover
    expect(addCalendarDays('2026-12-31', 1)).toBe('2027-01-01')
    expect(addCalendarDays('2027-01-01', -1)).toBe('2026-12-31')

    // Early years (0099/0100) do not suffer from JS Date.UTC 1900-year mapping
    expect(addCalendarDays('0100-01-01', -1)).toBe('0099-12-31')
    expect(getWeekDates('0100-01-01', 'monday')).toHaveLength(7)
  })

  it('does not skip or repeat days across spring-forward and fall-back DST dates', () => {
    // US 2026 DST: spring forward 2026-03-08, fall back 2026-11-01
    expect(addCalendarDays('2026-03-07', 1)).toBe('2026-03-08')
    expect(addCalendarDays('2026-03-08', 1)).toBe('2026-03-09')
    expect(addCalendarDays('2026-03-09', -1)).toBe('2026-03-08')

    expect(addCalendarDays('2026-10-31', 1)).toBe('2026-11-01')
    expect(addCalendarDays('2026-11-01', 1)).toBe('2026-11-02')
    expect(addCalendarDays('2026-11-02', -1)).toBe('2026-11-01')

    // EU 2026 DST: spring forward 2026-03-29, fall back 2026-10-25
    expect(addCalendarDays('2026-03-28', 1)).toBe('2026-03-29')
    expect(addCalendarDays('2026-03-29', 1)).toBe('2026-03-30')
    expect(addCalendarDays('2026-10-24', 1)).toBe('2026-10-25')
    expect(addCalendarDays('2026-10-25', 1)).toBe('2026-10-26')
  })

  it('extracts day of week, day of month, and month start purely from the date key', () => {
    // 2026-03-15 is a Sunday
    expect(getDayOfWeek('2026-03-15')).toBe(0)
    expect(getDayOfWeek('2026-03-16')).toBe(1)
    expect(getDayOfMonth('2026-03-01')).toBe(1)
    expect(getDayOfMonth('2026-12-31')).toBe(31)
    expect(getMonthStart('2026-03-31')).toBe('2026-03-01')
    expect(getMonthStart('2027-01-01')).toBe('2027-01-01')
  })

  it('formats labels consistently regardless of host timezone', () => {
    expect(
      formatCalendarDateLabel('2026-03-08', { weekday: 'short', month: 'short', day: 'numeric' }),
    ).toBe('Sun, Mar 8')
    expect(formatCalendarDateLabel('2026-12-31', { month: 'short', day: 'numeric' })).toBe(
      'Dec 31',
    )
    expect(formatRelativeCalendarDate('2026-03-15', '2026-03-15')).toBe('Today')
    expect(formatRelativeCalendarDate('2026-03-14', '2026-03-15')).toBe('Yesterday')
    expect(formatRelativeCalendarDate('2026-03-13', '2026-03-15')).toBe('Fri, Mar 13')
  })
})

describe('getLocalCalendarDate and getLocalTimeHHMM across zones and boundaries', () => {
  it('keeps late evening writes west of UTC on the local calendar date', () => {
    // 2026-03-15 22:30 EDT in New York is 2026-03-16 02:30 UTC
    const lateDinnerNY = new Date('2026-03-16T02:30:00Z')
    expect(getLocalCalendarDate(lateDinnerNY, 'America/New_York')).toBe('2026-03-15')
    expect(getLocalTimeHHMM(lateDinnerNY, 'America/New_York')).toBe('22:30')

    // Same instant in Los Angeles is 19:30 PDT on 2026-03-15
    expect(getLocalCalendarDate(lateDinnerNY, 'America/Los_Angeles')).toBe('2026-03-15')
    expect(getLocalTimeHHMM(lateDinnerNY, 'America/Los_Angeles')).toBe('19:30')

    // Same instant in Pago Pago (UTC-11) is 15:30 on 2026-03-15
    expect(getLocalCalendarDate(lateDinnerNY, 'Pacific/Pago_Pago')).toBe('2026-03-15')

    // Same instant in UTC is already 2026-03-16
    expect(getLocalCalendarDate(lateDinnerNY, 'UTC')).toBe('2026-03-16')
  })

  it('keeps early morning and evening writes east of UTC on the local calendar date', () => {
    // 2026-03-16 00:30 JST in Tokyo is 2026-03-15 15:30 UTC
    const afterMidnightTokyo = new Date('2026-03-15T15:30:00Z')
    expect(getLocalCalendarDate(afterMidnightTokyo, 'Asia/Tokyo')).toBe('2026-03-16')
    expect(getLocalTimeHHMM(afterMidnightTokyo, 'Asia/Tokyo')).toBe('00:30')

    // 2026-03-15 23:45 JST in Tokyo is 2026-03-15 14:45 UTC
    const lateEveningTokyo = new Date('2026-03-15T14:45:00Z')
    expect(getLocalCalendarDate(lateEveningTokyo, 'Asia/Tokyo')).toBe('2026-03-15')
    expect(getLocalTimeHHMM(lateEveningTokyo, 'Asia/Tokyo')).toBe('23:45')

    // Extreme UTC+14 (Kiritimati): 2026-03-16 12:30 local is 2026-03-15 22:30 UTC
    const middayKiritimati = new Date('2026-03-15T22:30:00Z')
    expect(getLocalCalendarDate(middayKiritimati, 'Pacific/Kiritimati')).toBe('2026-03-16')
    expect(getLocalTimeHHMM(middayKiritimati, 'Pacific/Kiritimati')).toBe('12:30')

    // Half-hour offset (Kolkata UTC+5:30): 2026-03-16 00:15 IST is 2026-03-15 18:45 UTC
    const kolkataMidnight = new Date('2026-03-15T18:45:00Z')
    expect(getLocalCalendarDate(kolkataMidnight, 'Asia/Kolkata')).toBe('2026-03-16')
    expect(getLocalTimeHHMM(kolkataMidnight, 'Asia/Kolkata')).toBe('00:15')
  })

  it('handles exact midnight, month-end, and year-end transitions in multiple zones', () => {
    // New York New Year's Eve 23:59:59 EST -> New Year's Day 00:00:00 EST
    expect(getLocalCalendarDate(new Date('2027-01-01T04:59:59Z'), 'America/New_York')).toBe(
      '2026-12-31',
    )
    expect(getLocalTimeHHMM(new Date('2027-01-01T04:59:59Z'), 'America/New_York')).toBe('23:59')
    expect(getLocalCalendarDate(new Date('2027-01-01T05:00:00Z'), 'America/New_York')).toBe(
      '2027-01-01',
    )
    expect(getLocalTimeHHMM(new Date('2027-01-01T05:00:00Z'), 'America/New_York')).toBe('00:00')

    // Tokyo New Year's Eve 23:59:59 JST -> New Year's Day 00:00:00 JST
    expect(getLocalCalendarDate(new Date('2026-12-31T14:59:59Z'), 'Asia/Tokyo')).toBe('2026-12-31')
    expect(getLocalCalendarDate(new Date('2026-12-31T15:00:00Z'), 'Asia/Tokyo')).toBe('2027-01-01')
    expect(getLocalTimeHHMM(new Date('2026-12-31T15:00:00Z'), 'Asia/Tokyo')).toBe('00:00')

    // Month end: 2026-03-31 23:30 EDT in New York (already 2026-04-01 03:30 UTC)
    expect(getLocalCalendarDate(new Date('2026-04-01T03:30:00Z'), 'America/New_York')).toBe(
      '2026-03-31',
    )
  })

  it('handles both spring-forward and fall-back daylight-saving transitions', () => {
    // US Spring Forward: 2026-03-08 01:59 EST (06:59Z) -> 03:00 EDT (07:00Z)
    expect(getLocalCalendarDate(new Date('2026-03-08T06:59:00Z'), 'America/New_York')).toBe(
      '2026-03-08',
    )
    expect(getLocalTimeHHMM(new Date('2026-03-08T06:59:00Z'), 'America/New_York')).toBe('01:59')
    expect(getLocalCalendarDate(new Date('2026-03-08T07:00:00Z'), 'America/New_York')).toBe(
      '2026-03-08',
    )
    expect(getLocalTimeHHMM(new Date('2026-03-08T07:00:00Z'), 'America/New_York')).toBe('03:00')

    // Evening of spring-forward day (22:30 EDT = next day 02:30 UTC)
    expect(getLocalCalendarDate(new Date('2026-03-09T02:30:00Z'), 'America/New_York')).toBe(
      '2026-03-08',
    )

    // US Fall Back: 2026-11-01 01:30 EDT (05:30Z) and repeated 01:30 EST (06:30Z)
    expect(getLocalCalendarDate(new Date('2026-11-01T05:30:00Z'), 'America/New_York')).toBe(
      '2026-11-01',
    )
    expect(getLocalTimeHHMM(new Date('2026-11-01T05:30:00Z'), 'America/New_York')).toBe('01:30')
    expect(getLocalCalendarDate(new Date('2026-11-01T06:30:00Z'), 'America/New_York')).toBe(
      '2026-11-01',
    )
    expect(getLocalTimeHHMM(new Date('2026-11-01T06:30:00Z'), 'America/New_York')).toBe('01:30')

    // Evening of fall-back day (22:30 EST = next day 03:30 UTC)
    expect(getLocalCalendarDate(new Date('2026-11-02T03:30:00Z'), 'America/New_York')).toBe(
      '2026-11-01',
    )

    // Southern hemisphere DST (Australia/Sydney): fall back 2026-04-05, spring forward 2026-10-04
    expect(getLocalCalendarDate(new Date('2026-04-04T15:30:00Z'), 'Australia/Sydney')).toBe(
      '2026-04-05',
    )
    expect(getLocalCalendarDate(new Date('2026-10-03T16:30:00Z'), 'Australia/Sydney')).toBe(
      '2026-10-04',
    )

    // EU DST (Europe/London): spring forward 2026-03-29 00:59 GMT -> 02:00 BST, fall back 2026-10-25
    expect(getLocalCalendarDate(new Date('2026-03-29T00:59:00Z'), 'Europe/London')).toBe(
      '2026-03-29',
    )
    expect(getLocalTimeHHMM(new Date('2026-03-29T00:59:00Z'), 'Europe/London')).toBe('00:59')
    expect(getLocalCalendarDate(new Date('2026-03-29T01:00:00Z'), 'Europe/London')).toBe(
      '2026-03-29',
    )
    expect(getLocalTimeHHMM(new Date('2026-03-29T01:00:00Z'), 'Europe/London')).toBe('02:00')
    expect(getLocalCalendarDate(new Date('2026-10-25T00:30:00Z'), 'Europe/London')).toBe(
      '2026-10-25',
    )
    expect(getLocalTimeHHMM(new Date('2026-10-25T00:30:00Z'), 'Europe/London')).toBe('01:30')
    expect(getLocalCalendarDate(new Date('2026-10-25T01:30:00Z'), 'Europe/London')).toBe(
      '2026-10-25',
    )
    expect(getLocalTimeHHMM(new Date('2026-10-25T01:30:00Z'), 'Europe/London')).toBe('01:30')
  })

  it('matches the runtime local timezone when timeZone argument is omitted', () => {
    const runtimeZone = Intl.DateTimeFormat().resolvedOptions().timeZone
    const instants = [
      new Date('2026-03-08T06:59:00Z'),
      new Date('2026-03-08T07:00:00Z'),
      new Date('2026-03-16T02:30:00Z'),
      new Date('2026-03-15T15:30:00Z'),
      new Date('2026-11-01T05:30:00Z'),
      new Date('2026-11-01T06:30:00Z'),
      new Date('2026-12-31T14:59:59Z'),
      new Date('2027-01-01T04:59:59Z'),
    ]

    for (const instant of instants) {
      expect(getLocalCalendarDate(instant)).toBe(getLocalCalendarDate(instant, runtimeZone))
      expect(getLocalTimeHHMM(instant)).toBe(getLocalTimeHHMM(instant, runtimeZone))
    }
  })
})

describe('getWeekDates for Monday and Sunday week starts', () => {
  it('computes 7 consecutive dates for Monday start across a Sunday reference', () => {
    // 2026-03-15 is a Sunday
    expect(getWeekDates('2026-03-15', 'monday')).toEqual([
      '2026-03-09',
      '2026-03-10',
      '2026-03-11',
      '2026-03-12',
      '2026-03-13',
      '2026-03-14',
      '2026-03-15',
    ])
  })

  it('computes 7 consecutive dates for Sunday start across a Sunday reference', () => {
    // 2026-03-15 is a Sunday -> starts a new week under Sunday start
    expect(getWeekDates('2026-03-15', 'sunday')).toEqual([
      '2026-03-15',
      '2026-03-16',
      '2026-03-17',
      '2026-03-18',
      '2026-03-19',
      '2026-03-20',
      '2026-03-21',
    ])
  })

  it('crosses year and DST boundaries cleanly for both Monday and Sunday starts', () => {
    // 2026-12-31 is Thursday
    expect(getWeekDates('2026-12-31', 'monday')).toEqual([
      '2026-12-28',
      '2026-12-29',
      '2026-12-30',
      '2026-12-31',
      '2027-01-01',
      '2027-01-02',
      '2027-01-03',
    ])
    expect(getWeekDates('2026-12-31', 'sunday')).toEqual([
      '2026-12-27',
      '2026-12-28',
      '2026-12-29',
      '2026-12-30',
      '2026-12-31',
      '2027-01-01',
      '2027-01-02',
    ])

    // Week containing US spring forward (2026-03-08, Sunday)
    expect(getWeekDates('2026-03-08', 'monday')).toEqual([
      '2026-03-02',
      '2026-03-03',
      '2026-03-04',
      '2026-03-05',
      '2026-03-06',
      '2026-03-07',
      '2026-03-08',
    ])
    expect(getWeekDates('2026-03-08', 'sunday')).toEqual([
      '2026-03-08',
      '2026-03-09',
      '2026-03-10',
      '2026-03-11',
      '2026-03-12',
      '2026-03-13',
      '2026-03-14',
    ])
  })
})

describe('MobileContext foregrounding and manual date selection state machine', () => {
  it('advances Today when foregrounded after local midnight while following Today', () => {
    const beforeMidnight = new Date('2026-03-16T03:55:00Z') // 23:55 EDT on 2026-03-15
    const afterMidnight = new Date('2026-03-16T04:05:00Z') // 00:05 EDT on 2026-03-16

    const initial = createCalendarSelectionState(beforeMidnight, 'America/New_York')
    expect(initial).toEqual({
      today: '2026-03-15',
      selectedDate: '2026-03-15',
      isFollowingToday: true,
    })

    const resumed = reconcileCalendarDateOnResume(initial, afterMidnight, 'America/New_York')
    expect(resumed).toEqual({
      today: '2026-03-16',
      selectedDate: '2026-03-16',
      isFollowingToday: true,
    })
  })

  it('preserves a manually selected date when foregrounded after local midnight', () => {
    const beforeMidnight = new Date('2026-03-16T03:55:00Z') // 2026-03-15 in NY
    const afterMidnight = new Date('2026-03-16T12:00:00Z') // 2026-03-16 in NY

    const initial = createCalendarSelectionState(beforeMidnight, 'America/New_York')
    const reviewingYesterday = selectCalendarDate(
      initial,
      '2026-03-14',
      beforeMidnight,
      'America/New_York',
    )
    expect(reviewingYesterday).toEqual({
      today: '2026-03-15',
      selectedDate: '2026-03-14',
      isFollowingToday: false,
    })

    const resumed = reconcileCalendarDateOnResume(
      reviewingYesterday,
      afterMidnight,
      'America/New_York',
    )
    expect(resumed).toEqual({
      today: '2026-03-16',
      selectedDate: '2026-03-14',
      isFollowingToday: false,
    })
  })

  it('resumes following Today once the user navigates back to Today', () => {
    const day1 = new Date('2026-03-15T16:00:00Z') // 2026-03-15 in NY
    const day2 = new Date('2026-03-16T16:00:00Z') // 2026-03-16 in NY

    let state = createCalendarSelectionState(day1, 'America/New_York')
    state = selectCalendarDate(state, '2026-03-14', day1, 'America/New_York')
    expect(state.isFollowingToday).toBe(false)

    state = selectCalendarDate(state, '2026-03-15', day1, 'America/New_York')
    expect(state.isFollowingToday).toBe(true)

    state = reconcileCalendarDateOnResume(state, day2, 'America/New_York')
    expect(state).toEqual({
      today: '2026-03-16',
      selectedDate: '2026-03-16',
      isFollowingToday: true,
    })
  })

  it('adjusts Today after westward travel across the International Date Line', () => {
    const instant = new Date('2026-03-15T16:00:00Z')
    // Tokyo: 2026-03-16 01:00 JST; Honolulu: 2026-03-15 06:00 HST
    const inTokyo = createCalendarSelectionState(instant, 'Asia/Tokyo')
    expect(inTokyo.selectedDate).toBe('2026-03-16')

    const landedInHonolulu = reconcileCalendarDateOnResume(inTokyo, instant, 'Pacific/Honolulu')
    expect(landedInHonolulu).toEqual({
      today: '2026-03-15',
      selectedDate: '2026-03-15',
      isFollowingToday: true,
    })
  })

  it('returns the same reference on resume when the local date has not changed', () => {
    const t1 = new Date('2026-03-15T14:00:00Z')
    const t2 = new Date('2026-03-15T20:00:00Z')
    const state = createCalendarSelectionState(t1, 'America/New_York')
    expect(reconcileCalendarDateOnResume(state, t2, 'America/New_York')).toBe(state)
  })

  it('keeps a manually reviewed past week anchored across a week-boundary midnight rollover', () => {
    // Sunday 2026-03-15 23:55 EDT -> Monday 2026-03-16 00:05 EDT (Monday week start)
    const beforeMidnight = new Date('2026-03-16T03:55:00Z')
    const afterMidnight = new Date('2026-03-16T04:05:00Z')

    const initial = createCalendarSelectionState(beforeMidnight, 'America/New_York')
    expect(initial.selectedDate).toBe('2026-03-15')

    // User taps "Previous week" -> reviews Mar 2..8
    let reviewed = stepReviewedWeekDate(null, initial.selectedDate, -1, 'monday')
    expect(reviewed).toBe('2026-03-08')
    expect(getWeekDates(reviewed!, 'monday')).toEqual([
      '2026-03-02',
      '2026-03-03',
      '2026-03-04',
      '2026-03-05',
      '2026-03-06',
      '2026-03-07',
      '2026-03-08',
    ])

    // App foregrounds after midnight on Monday -> selectedDate advances to 2026-03-16,
    // but the reviewed past week stays anchored on Mar 2..8 instead of jumping to Mar 9..15
    const resumed = reconcileCalendarDateOnResume(initial, afterMidnight, 'America/New_York')
    expect(resumed.selectedDate).toBe('2026-03-16')
    const weekAfterResume = reviewed ?? resumed.selectedDate
    expect(getWeekDates(weekAfterResume, 'monday')).toEqual([
      '2026-03-02',
      '2026-03-03',
      '2026-03-04',
      '2026-03-05',
      '2026-03-06',
      '2026-03-07',
      '2026-03-08',
    ])

    // Stepping forward once moves to Mar 9..15; stepping forward again lands in Today's week and resumes following Today
    reviewed = stepReviewedWeekDate(reviewed, resumed.selectedDate, 1, 'monday')
    expect(reviewed).toBe('2026-03-15')
    expect(getWeekDates(reviewed!, 'monday')[0]).toBe('2026-03-09')

    reviewed = stepReviewedWeekDate(reviewed, resumed.selectedDate, 1, 'monday')
    expect(reviewed).toBeNull()
  })

  it('keeps a manually reviewed past week anchored across a Sunday-start week rollover', () => {
    // Saturday 2026-03-14 23:55 EDT -> Sunday 2026-03-15 00:05 EDT (Sunday week start)
    const beforeMidnight = new Date('2026-03-15T03:55:00Z')
    const afterMidnight = new Date('2026-03-15T04:05:00Z')

    const initial = createCalendarSelectionState(beforeMidnight, 'America/New_York')
    expect(initial.selectedDate).toBe('2026-03-14')

    // User taps "Previous week" -> reviews Mar 1..7
    const reviewed = stepReviewedWeekDate(null, initial.selectedDate, -1, 'sunday')
    expect(reviewed).toBe('2026-03-07')
    expect(getWeekDates(reviewed!, 'sunday')).toEqual([
      '2026-03-01',
      '2026-03-02',
      '2026-03-03',
      '2026-03-04',
      '2026-03-05',
      '2026-03-06',
      '2026-03-07',
    ])

    const resumed = reconcileCalendarDateOnResume(initial, afterMidnight, 'America/New_York')
    expect(resumed.selectedDate).toBe('2026-03-15')
    expect(getWeekDates(reviewed ?? resumed.selectedDate, 'sunday')[0]).toBe('2026-03-01')
  })
})

describe('server request date and timezone resolution', () => {
  it('validates IANA timezones and falls back to UTC when missing or invalid', () => {
    expect(isValidTimeZone('America/New_York')).toBe(true)
    expect(isValidTimeZone('Asia/Tokyo')).toBe(true)
    expect(isValidTimeZone('Not/A_Zone')).toBe(false)
    expect(isValidTimeZone('')).toBe(false)

    const bareRequest = new Request('http://localhost/api/log')
    expect(resolveRequestTimeZone(bareRequest)).toBe(DEFAULT_SERVER_TIMEZONE)

    const headerRequest = new Request('http://localhost/api/log', {
      headers: { [TIMEZONE_HEADER]: 'America/Los_Angeles' },
    })
    expect(resolveRequestTimeZone(headerRequest)).toBe('America/Los_Angeles')
    expect(resolveRequestTimeZone(headerRequest, 'Asia/Tokyo')).toBe('Asia/Tokyo')

    const badHeaderRequest = new Request('http://localhost/api/log', {
      headers: { [TIMEZONE_HEADER]: 'Mars/Olympus_Mons' },
    })
    expect(resolveRequestTimeZone(badHeaderRequest)).toBe('UTC')
  })

  it('keeps explicit YYYY-MM-DD dates intact and computes local date when omitted', () => {
    // 2026-03-15 22:30 EDT = 2026-03-16 02:30 UTC
    const now = new Date('2026-03-16T02:30:00Z')
    const nyRequest = new Request('http://localhost/api/log', {
      headers: { [TIMEZONE_HEADER]: 'America/New_York' },
    })
    const bareRequest = new Request('http://localhost/api/log')

    // Explicit date is kept verbatim
    expect(
      resolveCalendarDateForRequest({ date: '2026-03-14', request: nyRequest, now }),
    ).toEqual({ ok: true, date: '2026-03-14', timeZone: 'America/New_York' })

    // Omitted date uses X-Timezone header (evening west of UTC stays on 2026-03-15)
    expect(resolveCalendarDateForRequest({ request: nyRequest, now })).toEqual({
      ok: true,
      date: '2026-03-15',
      timeZone: 'America/New_York',
    })

    // Omitted date and omitted timezone falls back deterministically to UTC
    expect(resolveCalendarDateForRequest({ request: bareRequest, now })).toEqual({
      ok: true,
      date: '2026-03-16',
      timeZone: 'UTC',
    })

    // Invalid explicit date is rejected
    expect(
      resolveCalendarDateForRequest({ date: '2026-02-30', request: nyRequest, now }),
    ).toEqual({ ok: false, error: 'Invalid date format, expected YYYY-MM-DD' })
  })
})
