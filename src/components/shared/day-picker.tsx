'use client'

import { ChevronLeft, ChevronRight } from 'lucide-react'
import { Button } from '@/components/ui/button'
import { addCalendarDays, formatRelativeCalendarDate, type CalendarDate } from '@/lib/utils/calendar-date'
import { vibrate } from '@/lib/utils/haptics'

interface DayPickerProps {
  date: CalendarDate
  today: CalendarDate
  onDateChange: (date: CalendarDate) => void
}

/** Steps through calendar days. Days after today cannot be chosen. */
export function DayPicker({ date, today, onDateChange }: DayPickerProps) {
  const atToday = date >= today

  function step(offset: number) {
    const next = addCalendarDays(date, offset)
    // Only forward is limited, so a date already ahead can still be left
    if (offset > 0 && next > today) return
    onDateChange(next)
    vibrate()
  }

  return (
    <div role="group" aria-label="Day" className="flex items-center justify-between">
      <Button
        variant="ghost"
        size="icon"
        className="rounded-full text-muted-foreground"
        onClick={() => step(-1)}
        aria-label="Previous day"
      >
        <ChevronLeft aria-hidden="true" />
      </Button>
      <span aria-live="polite" className="text-sm font-medium text-foreground">
        {formatRelativeCalendarDate(date, today)}
      </span>
      {/* aria-disabled, so keyboard focus is not dropped on reaching today. */}
      <Button
        variant="ghost"
        size="icon"
        className="rounded-full text-muted-foreground aria-disabled:cursor-default aria-disabled:opacity-30 aria-disabled:hover:bg-transparent"
        onClick={() => step(1)}
        aria-disabled={atToday}
        aria-label="Next day"
      >
        <ChevronRight aria-hidden="true" />
      </Button>
    </div>
  )
}
