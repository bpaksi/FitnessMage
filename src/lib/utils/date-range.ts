import type { ReportRange } from '@/lib/types/report'
import {
  DAY_OF_WEEK_MAP,
  addCalendarDays,
  getLocalCalendarDate,
  getMonthStart,
  getWeekDates,
  type CalendarDate,
} from './calendar-date'

export const DAY_MAP: Record<string, number> = DAY_OF_WEEK_MAP

export function getDateRange(
  range: ReportRange,
  weekStartDay: string,
  referenceDate: CalendarDate = getLocalCalendarDate(),
): { start: CalendarDate; end: CalendarDate } {
  if (range === 'last_30_days') {
    return {
      start: addCalendarDays(referenceDate, -29),
      end: referenceDate,
    }
  }

  if (range === 'this_month') {
    return {
      start: getMonthStart(referenceDate),
      end: referenceDate,
    }
  }

  const targetReference =
    range === 'last_week' ? addCalendarDays(referenceDate, -7) : referenceDate
  const weekDates = getWeekDates(targetReference, weekStartDay)

  return {
    start: weekDates[0],
    end: weekDates[6],
  }
}
