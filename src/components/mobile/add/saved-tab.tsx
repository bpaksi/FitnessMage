'use client'

import { Star, UtensilsCrossed } from 'lucide-react'
import { useFavorites } from '@/hooks/use-favorites'
import { useMeals } from '@/hooks/use-meals'
import { getUserErrorMessage, isAuthLossError } from '@/lib/mobile/api-client'
import { RequestErrorBanner } from '@/components/mobile/request-error-banner'
import { FoodListItem } from './food-list-item'
import type { Food } from '@/lib/types/food'
import type { Meal } from '@/lib/types/meal'

interface SavedTabProps {
  onSelectFood: (food: Food) => void
  onQuickAddFood: (food: Food) => void
  onSelectMeal: (meal: Meal) => void
}

export function SavedTab({ onSelectFood, onQuickAddFood, onSelectMeal }: SavedTabProps) {
  const { meals, error: mealsError, isLoading: mealsLoading, mutate: mutateMeals } = useMeals()
  const {
    favorites,
    error: favoritesError,
    isLoading: favoritesLoading,
    mutate: mutateFavorites,
  } = useFavorites()

  const showMealsError = Boolean(mealsError && !isAuthLossError(mealsError))
  const showFavoritesError = Boolean(favoritesError && !isAuthLossError(favoritesError))

  if (mealsLoading && favoritesLoading && meals.length === 0 && favorites.length === 0) {
    return (
      <div className="space-y-2 px-1 py-2">
        {[1, 2, 3].map((i) => (
          <div key={i} className="h-12 animate-pulse rounded-lg bg-card" />
        ))}
      </div>
    )
  }

  return (
    <div className="space-y-4">
      {/* Meals Section */}
      <section>
        <h3 className="mb-2 text-xs font-medium uppercase tracking-wider text-muted-foreground">Meals</h3>
        {showMealsError && (
          <RequestErrorBanner
            message={getUserErrorMessage(mealsError, 'Unable to load saved meals.')}
            onRetry={() => {
              void mutateMeals()
            }}
            className="mb-2"
          />
        )}
        {mealsLoading && meals.length === 0 ? (
          <div className="space-y-2">
            {[1, 2].map((i) => (
              <div key={i} className="h-12 animate-pulse rounded-lg bg-card" />
            ))}
          </div>
        ) : meals.length === 0 && !showMealsError ? (
          <div className="py-4 text-center">
            <UtensilsCrossed size={20} className="mx-auto mb-1.5 text-muted-foreground" />
            <p className="text-xs text-muted-foreground">No saved meals</p>
          </div>
        ) : (
          <div className="divide-y divide-border">
            {meals.map((meal) => {
              const mealTotals = meal.foods.reduce(
                (acc, mf) => ({
                  calories: acc.calories + mf.food.calories * mf.servings,
                  protein: acc.protein + mf.food.protein * mf.servings,
                  carbs: acc.carbs + mf.food.carbs * mf.servings,
                  fat: acc.fat + mf.food.fat * mf.servings,
                }),
                { calories: 0, protein: 0, carbs: 0, fat: 0 },
              )
              const ts = meal.total_servings || 1
              const perServing = {
                calories: Math.round(mealTotals.calories / ts),
                protein: Math.round((mealTotals.protein / ts) * 10) / 10,
                carbs: Math.round((mealTotals.carbs / ts) * 10) / 10,
                fat: Math.round((mealTotals.fat / ts) * 10) / 10,
              }

              return (
                <button
                  key={meal.id}
                  onClick={() => onSelectMeal(meal)}
                  className="flex w-full items-center justify-between px-2 py-2.5 text-left transition-colors active:bg-card"
                >
                  <div className="min-w-0 flex-1">
                    <p className="truncate text-sm text-foreground">{meal.name}</p>
                    <div className="flex items-center gap-2 text-[10px] text-muted-foreground">
                      {ts > 1 && <span>Makes {ts} servings</span>}
                      <span>{perServing.calories} cal</span>
                      <span>{perServing.protein}g P</span>
                      <span>{perServing.carbs}g C</span>
                      <span>{perServing.fat}g F</span>
                      {ts > 1 && <span className="text-muted-foreground">/ serving</span>}
                    </div>
                  </div>
                </button>
              )
            })}
          </div>
        )}
      </section>

      {/* Favorites Section */}
      <section>
        <h3 className="mb-2 text-xs font-medium uppercase tracking-wider text-muted-foreground">Favorites</h3>
        {showFavoritesError && (
          <RequestErrorBanner
            message={getUserErrorMessage(favoritesError, 'Unable to load favorites.')}
            onRetry={() => {
              void mutateFavorites()
            }}
            className="mb-2"
          />
        )}
        {favoritesLoading && favorites.length === 0 ? (
          <div className="space-y-2">
            {[1, 2].map((i) => (
              <div key={i} className="h-12 animate-pulse rounded-lg bg-card" />
            ))}
          </div>
        ) : favorites.length === 0 && !showFavoritesError ? (
          <div className="py-4 text-center">
            <Star size={20} className="mx-auto mb-1.5 fill-primary text-primary" />
            <p className="text-xs text-muted-foreground">Star foods you eat often</p>
          </div>
        ) : (
          <div className="divide-y divide-border">
            {favorites.map((food) => (
              <FoodListItem
                key={food.id}
                food={food}
                isFavorite={true}
                onSelect={onSelectFood}
                onQuickAdd={onQuickAddFood}
              />
            ))}
          </div>
        )}
      </section>
    </div>
  )
}
