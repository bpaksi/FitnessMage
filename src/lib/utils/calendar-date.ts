export type CalendarDate = string

export const TIMEZONE_HEADER = 'X-Timezone'
export const DEFAULT_SERVER_TIMEZONE = 'UTC'

export const DAY_OF_WEEK_MAP: Record<string, number> = {
  sunday: 0,
  monday: 1,
  tuesday: 2,
  wednesday: 3,
  thursday: 4,
  friday: 5,
  saturday: 6,
}

const CALENDAR_DATE_PATTERN = /^(\d{4})-(\d{2})-(\d{2})$/

export interface CalendarDateParts {
  year: number
  month: number
  day: number
}

export interface CalendarSelectionState {
  today: CalendarDate
  selectedDate: CalendarDate
  isFollowingToday: boolean
}

function pad2(value: number): string {
  return String(value).padStart(2, '0')
}

function pad4(value: number): string {
  return String(value).padStart(4, '0')
}

function createUtcCalendarDate(year: number, month: number, day: number): Date {
  const utc = new Date(0)
  utc.setUTCFullYear(year, month - 1, day)
  utc.setUTCHours(0, 0, 0, 0)
  return utc
}

export function formatCalendarDateFromParts(year: number, month: number, day: number): CalendarDate {
  return `${pad4(year)}-${pad2(month)}-${pad2(day)}`
}

export function parseCalendarDateParts(value: string): CalendarDateParts | null {
  const match = CALENDAR_DATE_PATTERN.exec(value)
  if (!match) return null

  const year = Number(match[1])
  const month = Number(match[2])
  const day = Number(match[3])

  if (month < 1 || month > 12 || day < 1 || day > 31) return null

  const utc = createUtcCalendarDate(year, month, day)
  if (
    utc.getUTCFullYear() !== year ||
    utc.getUTCMonth() + 1 !== month ||
    utc.getUTCDate() !== day
  ) {
    return null
  }

  return { year, month, day }
}

export function isValidCalendarDate(value: unknown): value is CalendarDate {
  return typeof value === 'string' && parseCalendarDateParts(value) !== null
}

function requireCalendarDateParts(dateStr: CalendarDate): CalendarDateParts {
  const parts = parseCalendarDateParts(dateStr)
  if (!parts) {
    throw new RangeError(`Invalid calendar date "${dateStr}", expected YYYY-MM-DD`)
  }
  return parts
}

export function isValidTimeZone(value: unknown): value is string {
  if (typeof value !== 'string') return false
  const trimmed = value.trim()
  if (!trimmed) return false
  try {
    new Intl.DateTimeFormat('en-US', { timeZone: trimmed })
    return true
  } catch {
    return false
  }
}

export function getBrowserTimeZone(): string | undefined {
  if (typeof Intl === 'undefined' || typeof Intl.DateTimeFormat !== 'function') {
    return undefined
  }
  const timeZone = Intl.DateTimeFormat().resolvedOptions().timeZone
  return isValidTimeZone(timeZone) ? timeZone : undefined
}

/**
 * Converts a point-in-time instant into a civil calendar date (YYYY-MM-DD)
 * in either the given IANA timezone or the runtime's local timezone.
 *
 * Never uses Date.prototype.toISOString() on a local Date, which converts to UTC.
 */
export function getLocalCalendarDate(now: Date = new Date(), timeZone?: string): CalendarDate {
  if (timeZone) {
    const parts = new Intl.DateTimeFormat('en-US', {
      timeZone,
      year: 'numeric',
      month: '2-digit',
      day: '2-digit',
    }).formatToParts(now)

    const year = parts.find((p) => p.type === 'year')?.value
    const month = parts.find((p) => p.type === 'month')?.value
    const day = parts.find((p) => p.type === 'day')?.value

    if (!year || !month || !day) {
      throw new Error(`Failed to format calendar date for timezone "${timeZone}"`)
    }

    return `${year}-${month}-${day}`
  }

  return formatCalendarDateFromParts(now.getFullYear(), now.getMonth() + 1, now.getDate())
}

/**
 * Formats a point-in-time instant into 24-hour local wall-clock time (HH:MM)
 * in either the given IANA timezone or the runtime's local timezone.
 */
export function getLocalTimeHHMM(now: Date = new Date(), timeZone?: string): string {
  if (timeZone) {
    const parts = new Intl.DateTimeFormat('en-US', {
      timeZone,
      hour: '2-digit',
      minute: '2-digit',
      hourCycle: 'h23',
    }).formatToParts(now)

    const rawHour = parts.find((p) => p.type === 'hour')?.value
    const minute = parts.find((p) => p.type === 'minute')?.value

    if (!rawHour || !minute) {
      throw new Error(`Failed to format local time for timezone "${timeZone}"`)
    }

    // Some ICU builds may emit "24" for midnight; normalize to "00"
    const hour = rawHour === '24' ? '00' : rawHour.padStart(2, '0')
    return `${hour}:${minute.padStart(2, '0')}`
  }

  return `${pad2(now.getHours())}:${pad2(now.getMinutes())}`
}

/**
 * Pure civil-calendar day arithmetic using UTC midnight so daylight-saving
 * transitions and host timezone offsets can never skip or repeat a day.
 */
export function addCalendarDays(dateStr: CalendarDate, offsetDays: number): CalendarDate {
  const { year, month, day } = requireCalendarDateParts(dateStr)
  const utc = createUtcCalendarDate(year, month, day + offsetDays)
  return formatCalendarDateFromParts(
    utc.getUTCFullYear(),
    utc.getUTCMonth() + 1,
    utc.getUTCDate(),
  )
}

export function getDayOfWeek(dateStr: CalendarDate): number {
  const { year, month, day } = requireCalendarDateParts(dateStr)
  return createUtcCalendarDate(year, month, day).getUTCDay()
}

export function getDayOfMonth(dateStr: CalendarDate): number {
  return requireCalendarDateParts(dateStr).day
}

export function getMonthStart(dateStr: CalendarDate): CalendarDate {
  const { year, month } = requireCalendarDateParts(dateStr)
  return formatCalendarDateFromParts(year, month, 1)
}

export function getWeekDates(
  referenceDate: CalendarDate,
  weekStartDay: string = 'monday',
): CalendarDate[] {
  const dayOfWeek = getDayOfWeek(referenceDate)
  const startDayNum = DAY_OF_WEEK_MAP[weekStartDay.toLowerCase()] ?? 1
  const diff = (dayOfWeek - startDayNum + 7) % 7
  const weekStart = addCalendarDays(referenceDate, -diff)

  const dates: CalendarDate[] = []
  for (let i = 0; i < 7; i++) {
    dates.push(addCalendarDays(weekStart, i))
  }
  return dates
}

/**
 * Formats a date-only YYYY-MM-DD value for UI labels anchored to UTC so the
 * displayed weekday/month/day never drifts across timezones.
 */
export function formatCalendarDateLabel(
  dateStr: CalendarDate,
  options: Intl.DateTimeFormatOptions,
  locale = 'en-US',
): string {
  const { year, month, day } = requireCalendarDateParts(dateStr)
  const utc = createUtcCalendarDate(year, month, day)
  return new Intl.DateTimeFormat(locale, { ...options, timeZone: 'UTC' }).format(utc)
}

/**
 * Steps the Weekly view by a number of weeks using an absolute anchor date so
 * foregrounding across a week-boundary midnight rollover never shifts a past
 * week the user is reviewing. Returns null once the user steps back into
 * selectedDate's week so the view resumes following Today.
 */
export function stepReviewedWeekDate(
  reviewedWeekDate: CalendarDate | null,
  selectedDate: CalendarDate,
  offsetWeeks: number,
  weekStartDay: string = 'monday',
): CalendarDate | null {
  const currentRef = reviewedWeekDate ?? selectedDate
  const nextRef = addCalendarDays(currentRef, offsetWeeks * 7)
  const selectedWeek = getWeekDates(selectedDate, weekStartDay)
  if (nextRef >= selectedWeek[0] && nextRef <= selectedWeek[6]) {
    return null
  }
  return nextRef
}

export function formatRelativeCalendarDate(
  dateStr: CalendarDate,
  today: CalendarDate,
  locale = 'en-US',
): string {
  if (dateStr === today) return 'Today'
  if (dateStr === addCalendarDays(today, -1)) return 'Yesterday'
  return formatCalendarDateLabel(
    dateStr,
    { weekday: 'short', month: 'short', day: 'numeric' },
    locale,
  )
}

export function createCalendarSelectionState(
  now: Date = new Date(),
  timeZone?: string,
): CalendarSelectionState {
  const today = getLocalCalendarDate(now, timeZone)
  return {
    today,
    selectedDate: today,
    isFollowingToday: true,
  }
}

export function selectCalendarDate(
  _state: CalendarSelectionState,
  nextDate: CalendarDate,
  now: Date = new Date(),
  timeZone?: string,
): CalendarSelectionState {
  const today = getLocalCalendarDate(now, timeZone)
  return {
    today,
    selectedDate: nextDate,
    isFollowingToday: nextDate === today,
  }
}

/**
 * Reconciles selectedDate when the app returns to the foreground (or after
 * travel/midnight). Advances Today only when the user was following Today;
 * preserves manual selection when reviewing another date.
 */
export function reconcileCalendarDateOnResume(
  state: CalendarSelectionState,
  now: Date = new Date(),
  timeZone?: string,
): CalendarSelectionState {
  const currentToday = getLocalCalendarDate(now, timeZone)
  if (currentToday === state.today) {
    return state
  }

  if (state.isFollowingToday) {
    return {
      today: currentToday,
      selectedDate: currentToday,
      isFollowingToday: true,
    }
  }

  return {
    today: currentToday,
    selectedDate: state.selectedDate,
    isFollowingToday: state.selectedDate === currentToday,
  }
}

/**
 * Resolves the client timezone for server API routes when a client omits a date
 * or meal_type. Precedence:
 * 1. Explicit timezone param/body field (must be a valid IANA zone)
 * 2. X-Timezone request header (must be a valid IANA zone)
 * 3. Deterministic UTC fallback (never depends on server OS timezone)
 */
export function resolveRequestTimeZone(
  request: Request,
  explicitTimeZone?: unknown,
): string {
  if (isValidTimeZone(explicitTimeZone)) {
    return explicitTimeZone.trim()
  }

  const headerTimeZone = request.headers.get(TIMEZONE_HEADER)
  if (isValidTimeZone(headerTimeZone)) {
    return headerTimeZone.trim()
  }

  return DEFAULT_SERVER_TIMEZONE
}

export type ResolvedRequestDate =
  | { ok: true; date: CalendarDate; timeZone: string }
  | { ok: false; error: string }

/**
 * Resolves a calendar date for server API routes:
 * - If the client supplies an explicit YYYY-MM-DD date, validates and keeps it verbatim.
 * - If the client omits a date, computes today in the resolved request timezone
 *   (explicit timezone -> X-Timezone header -> UTC fallback).
 */
export function resolveCalendarDateForRequest(options: {
  date?: unknown
  request: Request
  timeZone?: unknown
  now?: Date
}): ResolvedRequestDate {
  const timeZone = resolveRequestTimeZone(options.request, options.timeZone)

  if (options.date !== undefined && options.date !== null && options.date !== '') {
    if (!isValidCalendarDate(options.date)) {
      return { ok: false, error: 'Invalid date format, expected YYYY-MM-DD' }
    }
    return { ok: true, date: options.date, timeZone }
  }

  return {
    ok: true,
    date: getLocalCalendarDate(options.now ?? new Date(), timeZone),
    timeZone,
  }
}
