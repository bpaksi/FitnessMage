'use client'

import { useState, useRef } from 'react'
import { Pill } from 'lucide-react'
import { Button } from '@/components/ui/button'
import { AmountInput } from '@/components/mobile/amount-input'
import { RequestErrorBanner } from '@/components/mobile/request-error-banner'
import { createIdempotencyKey } from '@/lib/mobile/api-client'
import type { SheetActionResult } from '@/components/mobile/track/edit-entry-sheet'
import type { Food } from '@/lib/types/food'
import type { MealType } from '@/lib/types/log'

interface FoodDetailCardProps {
  food: Food
  targetDate: string
  mealType: MealType
  onAdd: (food: Food, servings: number, idempotencyKey?: string) => Promise<SheetActionResult>
  onCancel: () => void
}

const SUPPLEMENT_NUTRIENTS = [
  { key: 'vitamin_d', label: 'Vitamin D', unit: 'mcg' },
  { key: 'vitamin_c', label: 'Vitamin C', unit: 'mg' },
  { key: 'vitamin_b12', label: 'B12', unit: 'mcg' },
  { key: 'calcium', label: 'Calcium', unit: 'mg' },
  { key: 'iron', label: 'Iron', unit: 'mg' },
  { key: 'magnesium', label: 'Magnesium', unit: 'mg' },
  { key: 'zinc', label: 'Zinc', unit: 'mg' },
  { key: 'folate', label: 'Folate', unit: 'mcg' },
] as const

export function FoodDetailCard({
  food,
  targetDate,
  mealType,
  onAdd,
  onCancel,
}: FoodDetailCardProps) {
  const [servings, setServings] = useState(1)
  const [submitting, setSubmitting] = useState(false)
  const [error, setError] = useState<string | null>(null)
  const operationRef = useRef<{ signature: string; key: string } | null>(null)
  const isSupplement = food.category === 'supplement'

  const visibleNutrients = isSupplement
    ? SUPPLEMENT_NUTRIENTS.filter((n) => food[n.key] != null && food[n.key]! > 0)
    : []

  async function handleAdd() {
    if (submitting || servings <= 0) return
    const signature = `${food.id}|${food.barcode ?? ''}|${food.name}|${servings}|${targetDate}|${mealType}`
    if (!operationRef.current || operationRef.current.signature !== signature) {
      operationRef.current = { signature, key: createIdempotencyKey() }
    }
    setSubmitting(true)
    setError(null)
    const result = await onAdd(food, servings, operationRef.current.key)
    setSubmitting(false)
    if (result.ok) {
      operationRef.current = null
    } else if (!result.isAuthLoss) {
      setError(result.errorMessage ?? 'Unable to log food. Please try again.')
    }
  }

  return (
    <div className="rounded-lg border border-border bg-card p-4">
      {error && (
        <RequestErrorBanner
          message={error}
          onRetry={handleAdd}
          retrying={submitting}
          className="mb-3"
        />
      )}

      {/* Name + supplement badge */}
      <div className="flex items-start gap-2">
        <div className="min-w-0 flex-1">
          <h3 className="text-sm font-medium text-foreground">{food.name}</h3>
          {food.brand && <p className="mt-0.5 text-xs text-muted-foreground">{food.brand}</p>}
          {food.barcode && (
            <p className="mt-0.5 text-xs text-muted-foreground tabular-nums">{food.barcode}</p>
          )}
        </div>
        {isSupplement && (
          <span className="flex shrink-0 items-center gap-1 rounded-full bg-supplement/15 px-2 py-0.5 text-xs font-medium text-supplement">
            <Pill size={12} />
            Supplement
          </span>
        )}
      </div>

      {/* Serving size callout */}
      <div className="mt-3 rounded-md bg-background px-3 py-2 text-center">
        <p className="text-xs text-muted-foreground">Serving size</p>
        <p className="text-sm font-medium text-foreground">{food.serving_size || '1 serving'}</p>
      </div>

      {/* Amount input */}
      <div className="mt-3">
        <AmountInput
          foodKey={`${food.name}|${food.brand ?? ''}`}
          servingSize={food.serving_size}
          servings={servings}
          onServingsChange={setServings}
        />
      </div>

      {/* Nutrient grid — macros for food, vitamins for supplements */}
      {isSupplement ? (
        visibleNutrients.length > 0 ? (
          <div className="mt-3 grid grid-cols-4 gap-2">
            {visibleNutrients.map((n) => (
              <div key={n.key} className="text-center">
                <p className="text-xs text-muted-foreground">{n.label}</p>
                <p className="text-sm font-medium text-supplement">
                  {Math.round(food[n.key]! * servings)}
                  <span className="text-xs font-normal text-muted-foreground"> {n.unit}</span>
                </p>
              </div>
            ))}
          </div>
        ) : (
          <p className="mt-3 text-center text-xs text-muted-foreground">No nutrient data available</p>
        )
      ) : (
        <div className="mt-3 grid grid-cols-4 gap-2">
          <div className="text-center">
            <p className="text-xs text-muted-foreground">Cal</p>
            <p className="text-sm font-medium text-calories">{Math.round(food.calories * servings)}</p>
          </div>
          <div className="text-center">
            <p className="text-xs text-muted-foreground">Protein</p>
            <p className="text-sm font-medium text-protein">{Math.round(food.protein * servings)}g</p>
          </div>
          <div className="text-center">
            <p className="text-xs text-muted-foreground">Carbs</p>
            <p className="text-sm font-medium text-carbs">{Math.round(food.carbs * servings)}g</p>
          </div>
          <div className="text-center">
            <p className="text-xs text-muted-foreground">Fat</p>
            <p className="text-sm font-medium text-fat">{Math.round(food.fat * servings)}g</p>
          </div>
        </div>
      )}

      {/* Actions */}
      <div className="mt-4 flex gap-2">
        <Button
          variant="outline"
          onClick={onCancel}
          disabled={submitting}
          className="flex-1 text-muted-foreground"
        >
          Wrong item
        </Button>
        <Button
          onClick={handleAdd}
          disabled={submitting || servings <= 0}
          className="flex-1 bg-primary text-primary-foreground hover:bg-primary/90"
        >
          {submitting ? 'Adding...' : 'Add to Log'}
        </Button>
      </div>
    </div>
  )
}
