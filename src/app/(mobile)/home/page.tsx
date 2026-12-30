'use client'

import { useMobileContext } from '@/contexts/mobile-context'
import { useDailySummary } from '@/hooks/use-daily-summary'
import { getUserErrorMessage, isAuthLossError } from '@/lib/mobile/api-client'
import { BottomNav } from '@/components/mobile/bottom-nav'
import { MacroProgressBar } from '@/components/mobile/macro-progress-bar'
import { NutritionDetailsSection } from '@/components/mobile/nutrition-details-section'
import { DatePicker } from '@/components/mobile/date-picker'
import { EmptyState } from '@/components/mobile/empty-state'
import { RequestErrorBanner } from '@/components/mobile/request-error-banner'
import { Sparkles } from 'lucide-react'

export default function HomePage() {
  const { selectedDate } = useMobileContext()
  const { summary, error, isLoading, mutate } = useDailySummary(selectedDate)

  const hasEntries = summary && summary.entries.length > 0
  const showError = Boolean(error && !isAuthLossError(error))

  return (
    <div className="flex min-h-svh flex-col pb-20">
      {/* Header */}
      <header className="px-4 pt-4" style={{ paddingTop: 'calc(env(safe-area-inset-top, 0px) + 16px)' }}>
        <h1 className="mb-4 text-lg font-light text-foreground">
          Fitness<span className="font-medium text-primary"> Mage</span>
        </h1>
        <DatePicker />
      </header>

      {/* Main Content */}
      <main className="flex-1 px-4 pt-6">
        {showError && (
          <RequestErrorBanner
            message={getUserErrorMessage(error, 'Unable to load daily summary.')}
            onRetry={() => {
              void mutate()
            }}
            className="mb-4"
          />
        )}

        {isLoading && !summary ? (
          <div className="space-y-6">
            {[1, 2, 3, 4, 5].map((i) => (
              <div key={i} className="space-y-2">
                <div className="h-3 w-20 animate-pulse rounded bg-secondary" />
                <div className="h-2.5 w-full animate-pulse rounded-full bg-secondary" />
              </div>
            ))}
          </div>
        ) : hasEntries ? (
          <section className="space-y-5" aria-label="Daily macro progress">
            <MacroProgressBar
              label="Calories"
              current={summary.totals.calories}
              goal={summary.goals.calories}
              color="var(--calories)"
              unit=" cal"
            />
            <MacroProgressBar
              label="Protein"
              current={summary.totals.protein}
              goal={summary.goals.protein}
              color="var(--protein)"
              unit="g"
            />
            <MacroProgressBar
              label="Carbs"
              current={summary.totals.carbs}
              goal={summary.goals.carbs}
              color="var(--carbs)"
              unit="g"
            />
            <MacroProgressBar
              label="Fat"
              current={summary.totals.fat}
              goal={summary.goals.fat}
              color="var(--fat)"
              unit="g"
            />
            <MacroProgressBar
              label="Water"
              current={summary.totals.water}
              goal={summary.goals.water}
              color="var(--water)"
              unit=" glasses"
            />

            {summary.extendedNutrients && (
              <NutritionDetailsSection extendedNutrients={summary.extendedNutrients} />
            )}
          </section>
        ) : !showError ? (
          <EmptyState
            icon={<Sparkles size={40} />}
            message="Log your first meal to see your progress"
            ctaLabel="Add Food"
            ctaHref="/add"
          />
        ) : null}
      </main>

      <BottomNav />
    </div>
  )
}
