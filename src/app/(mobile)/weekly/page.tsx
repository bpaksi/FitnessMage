'use client'

import { useState } from 'react'
import { useMobileContext } from '@/contexts/mobile-context'
import { useWeeklySummary } from '@/hooks/use-weekly-summary'
import { getUserErrorMessage, isAuthLossError } from '@/lib/mobile/api-client'
import { BottomNav } from '@/components/mobile/bottom-nav'
import { WeekGrid } from '@/components/mobile/weekly/week-grid'
import { EmptyState } from '@/components/mobile/empty-state'
import { RequestErrorBanner } from '@/components/mobile/request-error-banner'
import {
  addCalendarDays,
  formatCalendarDateLabel,
  getWeekDates,
  stepReviewedWeekDate,
  type CalendarDate,
} from '@/lib/utils/calendar-date'
import { BarChart3 } from 'lucide-react'

function vibrate() {
  if (typeof navigator !== 'undefined' && navigator.vibrate) navigator.vibrate(50)
}

export default function WeeklyPage() {
  const { today, selectedDate, userSettings } = useMobileContext()
  const [reviewedWeekDate, setReviewedWeekDate] = useState<CalendarDate | null>(null)

  const weekStartDay = userSettings?.week_start_day || 'monday'
  const weekOf = reviewedWeekDate ?? selectedDate

  const { weekly, error, isLoading, mutate } = useWeeklySummary(weekOf)

  const displayedWeekDates =
    weekly?.dates?.length === 7 ? weekly.dates : getWeekDates(weekOf, weekStartDay)
  const isNextWeekDisabled = addCalendarDays(displayedWeekDates[6], 1) > today

  function navigateWeek(offset: number) {
    vibrate()
    setReviewedWeekDate((prev) =>
      stepReviewedWeekDate(prev, selectedDate, offset, weekStartDay),
    )
  }

  const hasAnyData = weekly?.days.some((d) => d.totals !== null)
  const showError = Boolean(error && !isAuthLossError(error))

  return (
    <div className="flex min-h-svh flex-col pb-20">
      <header
        className="space-y-3 px-4 pt-4"
        style={{ paddingTop: 'calc(env(safe-area-inset-top, 0px) + 16px)' }}
      >
        <h1 className="text-lg font-medium text-foreground">Weekly</h1>

        {/* Week selector */}
        <div className="flex items-center justify-between">
          <button
            onClick={() => navigateWeek(-1)}
            className="flex size-11 items-center justify-center rounded-full text-muted-foreground transition-colors hover:bg-card"
            aria-label="Previous week"
          >
            <svg width="16" height="16" viewBox="0 0 16 16" fill="none">
              <path d="M10 12L6 8L10 4" stroke="currentColor" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round"/>
            </svg>
          </button>

          <span className="text-sm text-foreground">
            {weekly?.dates
              ? `${formatShortDate(weekly.dates[0])} – ${formatShortDate(weekly.dates[6])}`
              : '...'}
          </span>

          <button
            onClick={() => navigateWeek(1)}
            disabled={isNextWeekDisabled}
            className="flex size-11 items-center justify-center rounded-full text-muted-foreground transition-colors hover:bg-card disabled:opacity-30"
            aria-label="Next week"
          >
            <svg width="16" height="16" viewBox="0 0 16 16" fill="none">
              <path d="M6 4L10 8L6 12" stroke="currentColor" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round"/>
            </svg>
          </button>
        </div>
      </header>

      <main className="flex-1 px-4 pt-6">
        {showError && (
          <RequestErrorBanner
            message={getUserErrorMessage(error, 'Unable to load weekly summary.')}
            onRetry={() => {
              void mutate()
            }}
            className="mb-4"
          />
        )}

        {isLoading && !weekly ? (
          <div className="space-y-3">
            {[1, 2, 3, 4].map((i) => (
              <div key={i} className="h-10 animate-pulse rounded bg-card" />
            ))}
          </div>
        ) : weekly && hasAnyData ? (
          <WeekGrid days={weekly.days} goals={weekly.goals} />
        ) : !showError ? (
          <EmptyState
            icon={<BarChart3 size={40} />}
            message="Complete a full day to see your weekly progress"
            ctaLabel="Log Food"
            ctaHref="/add"
          />
        ) : null}
      </main>

      <BottomNav />
    </div>
  )
}

function formatShortDate(dateStr: string): string {
  return formatCalendarDateLabel(dateStr, { month: 'short', day: 'numeric' })
}
