'use client'

import { useRecentFoods } from '@/hooks/use-recent-foods'
import { getUserErrorMessage, isAuthLossError } from '@/lib/mobile/api-client'
import { FoodListItem } from './food-list-item'
import { Clock } from 'lucide-react'
import { EmptyState } from '@/components/mobile/empty-state'
import { RequestErrorBanner } from '@/components/mobile/request-error-banner'
import type { Food } from '@/lib/types/food'

interface RecentTabProps {
  onSelectFood: (food: Food) => void
  onQuickAddFood: (food: Food) => void
}

export function RecentTab({ onSelectFood, onQuickAddFood }: RecentTabProps) {
  const { foods, error, isLoading, mutate } = useRecentFoods()
  const showError = Boolean(error && !isAuthLossError(error))

  if (isLoading && foods.length === 0) {
    return (
      <div className="space-y-2 py-2">
        {[1, 2, 3, 4, 5].map((i) => (
          <div key={i} className="h-12 animate-pulse rounded-lg bg-[#0f172a]" />
        ))}
      </div>
    )
  }

  return (
    <div className="space-y-3">
      {showError && (
        <RequestErrorBanner
          message={getUserErrorMessage(error, 'Unable to load recent foods.')}
          onRetry={() => {
            void mutate()
          }}
        />
      )}

      {foods.length === 0 ? (
        !showError ? (
          <EmptyState icon={<Clock size={40} />} message="Your recently logged foods will appear here" />
        ) : null
      ) : (
        <div className="divide-y divide-[#1e293b]">
          {foods.map((food) => (
            <FoodListItem
              key={food.id}
              food={food}
              onSelect={onSelectFood}
              onQuickAdd={onQuickAddFood}
            />
          ))}
        </div>
      )}
    </div>
  )
}
