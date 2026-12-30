'use client'

import { useMobileContext } from '@/contexts/mobile-context'
import { addCalendarDays, formatRelativeCalendarDate } from '@/lib/utils/calendar-date'

function vibrate() {
  if (typeof navigator !== 'undefined' && navigator.vibrate) {
    navigator.vibrate(50)
  }
}

export function DatePicker() {
  const { today, selectedDate, setSelectedDate } = useMobileContext()

  function navigate(offset: number) {
    const newDate = addCalendarDays(selectedDate, offset)
    if (newDate > today) return
    setSelectedDate(newDate)
    vibrate()
  }

  const isAtOrAfterToday = selectedDate >= today

  return (
    <div className="flex items-center justify-between">
      <button
        onClick={() => navigate(-1)}
        className="flex size-11 items-center justify-center rounded-full text-muted-foreground transition-colors hover:bg-card"
        aria-label="Previous day"
      >
        <svg width="16" height="16" viewBox="0 0 16 16" fill="none">
          <path d="M10 12L6 8L10 4" stroke="currentColor" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round"/>
        </svg>
      </button>

      <span className="text-sm font-medium text-foreground">
        {formatRelativeCalendarDate(selectedDate, today)}
      </span>

      <button
        onClick={() => navigate(1)}
        disabled={isAtOrAfterToday}
        className="flex size-11 items-center justify-center rounded-full text-muted-foreground transition-colors hover:bg-card disabled:opacity-30"
        aria-label="Next day"
      >
        <svg width="16" height="16" viewBox="0 0 16 16" fill="none">
          <path d="M6 4L10 8L6 12" stroke="currentColor" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round"/>
        </svg>
      </button>
    </div>
  )
}
