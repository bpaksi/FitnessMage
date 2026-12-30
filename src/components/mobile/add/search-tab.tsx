'use client'

import { useState, useRef, useEffect } from 'react'
import { useFoodSearch } from '@/hooks/use-food-search'
import { getUserErrorMessage, isAuthLossError } from '@/lib/mobile/api-client'
import { RequestErrorBanner } from '@/components/mobile/request-error-banner'
import { FoodListItem } from './food-list-item'
import { PARTIAL_RESULTS_MESSAGE } from '@/lib/foods/provider-status'
import { Input } from '@/components/ui/input'
import type { Food } from '@/lib/types/food'

interface SearchTabProps {
  active?: boolean
  onSelectFood: (food: Food) => void
  onQuickAddFood: (food: Food) => void
}

export function SearchTab({ active, onSelectFood, onQuickAddFood }: SearchTabProps) {
  const inputRef = useRef<HTMLInputElement>(null)
  const [query, setQuery] = useState('')

  useEffect(() => {
    if (active) {
      // Small delay to ensure the tab content is visible before focusing
      requestAnimationFrame(() => inputRef.current?.focus())
    }
  }, [active])
  const { foods, partial, error, isLoading, mutate } = useFoodSearch(query)
  const showError = Boolean(error && !isAuthLossError(error))

  return (
    <div className="space-y-3">
      <Input
        ref={inputRef}
        placeholder="Search foods..."
        value={query}
        onChange={(e) => setQuery(e.target.value)}
        className="bg-card text-foreground placeholder:text-muted-foreground"
      />

      {showError && (
        <RequestErrorBanner
          message={getUserErrorMessage(error, 'Unable to search foods right now.')}
          onRetry={() => {
            void mutate()
          }}
        />
      )}

      {partial && !showError && (
        <p role="status" className="text-center text-xs text-warning">{PARTIAL_RESULTS_MESSAGE}</p>
      )}

      {isLoading && (
        <div className="space-y-2">
          {[1, 2, 3].map((i) => (
            <div key={i} className="h-12 animate-pulse rounded-lg bg-card" />
          ))}
        </div>
      )}

      {!isLoading && !showError && query.length >= 2 && foods.length === 0 && (
        <p className="py-6 text-center text-sm text-muted-foreground">
          No results for &ldquo;{query}&rdquo;
        </p>
      )}

      <div className="divide-y divide-border">
        {foods.map((food, i) => (
          <FoodListItem
            key={food.id || `search-${i}`}
            food={food}
            onSelect={onSelectFood}
            onQuickAdd={onQuickAddFood}
          />
        ))}
      </div>
    </div>
  )
}
