'use client'

import { useState, useRef } from 'react'
import { Drawer, DrawerContent, DrawerHeader, DrawerTitle } from '@/components/ui/drawer'
import { Button } from '@/components/ui/button'
import { RequestErrorBanner } from '@/components/mobile/request-error-banner'
import { createIdempotencyKey } from '@/lib/mobile/api-client'
import type { SheetActionResult } from '@/components/mobile/track/edit-entry-sheet'
import type { Meal } from '@/lib/types/meal'
import type { MealType } from '@/lib/types/log'

interface MealServingsPickerProps {
  meal: Meal | null
  targetDate: string
  mealType: MealType
  open: boolean
  onClose: () => void
  onConfirm: (meal: Meal, servings: number, idempotencyKey?: string) => Promise<SheetActionResult>
}

export function MealServingsPicker({
  meal,
  targetDate,
  mealType,
  open,
  onClose,
  onConfirm,
}: MealServingsPickerProps) {
  const [servings, setServings] = useState(1)
  const [submitting, setSubmitting] = useState(false)
  const [error, setError] = useState<string | null>(null)
  const [prevOpen, setPrevOpen] = useState(open)
  const operationRef = useRef<{ signature: string; key: string } | null>(null)

  if (prevOpen !== open) {
    setPrevOpen(open)
    if (open) {
      setServings(1)
      setError(null)
    }
  }

  if (!meal) return null

  const ts = meal.total_servings || 1

  // Calculate total meal macros
  const mealTotals = meal.foods.reduce(
    (acc, mf) => ({
      calories: acc.calories + mf.food.calories * mf.servings,
      protein: acc.protein + mf.food.protein * mf.servings,
      carbs: acc.carbs + mf.food.carbs * mf.servings,
      fat: acc.fat + mf.food.fat * mf.servings,
    }),
    { calories: 0, protein: 0, carbs: 0, fat: 0 },
  )

  // Per-serving macros * selected servings
  const preview = {
    calories: Math.round((mealTotals.calories / ts) * servings),
    protein: Math.round((mealTotals.protein / ts) * servings * 10) / 10,
    carbs: Math.round((mealTotals.carbs / ts) * servings * 10) / 10,
    fat: Math.round((mealTotals.fat / ts) * servings * 10) / 10,
  }

  function adjust(delta: number) {
    setServings((s) => {
      const next = Math.round((s + delta) * 2) / 2 // 0.5 increments
      return Math.max(0.5, Math.min(ts, next))
    })
  }

  async function handleConfirm() {
    if (!meal || submitting) return
    const signature = `${meal.id}|${servings}|${targetDate}|${mealType}`
    if (!operationRef.current || operationRef.current.signature !== signature) {
      operationRef.current = { signature, key: createIdempotencyKey() }
    }
    setSubmitting(true)
    setError(null)
    const result = await onConfirm(meal, servings, operationRef.current.key)
    setSubmitting(false)
    if (result.ok) {
      operationRef.current = null
      setServings(1)
      onClose()
    } else if (!result.isAuthLoss) {
      setError(result.errorMessage ?? 'Unable to log meal. Please try again.')
    }
  }

  return (
    <Drawer
      open={open}
      onOpenChange={(o) => {
        if (!o && !submitting) {
          operationRef.current = null
          setError(null)
          onClose()
        }
      }}
    >
      <DrawerContent className="border-border bg-card">
        <DrawerHeader>
          <DrawerTitle className="text-foreground">{meal.name}</DrawerTitle>
          {ts > 1 && (
            <p className="text-xs text-muted-foreground">Makes {ts} servings</p>
          )}
        </DrawerHeader>
        <div className="px-4 pb-8">
          {error && (
            <RequestErrorBanner
              message={error}
              onRetry={handleConfirm}
              retrying={submitting}
              className="mb-4"
            />
          )}

          {/* Servings control */}
          <div className="flex items-center justify-center gap-6 py-4">
            <button
              onClick={() => adjust(-0.5)}
              aria-label="Decrease servings"
              disabled={servings <= 0.5 || submitting}
              className="flex size-11 items-center justify-center rounded-full border border-input text-lg text-muted-foreground disabled:opacity-30"
            >
              -
            </button>
            <span className="min-w-[60px] text-center text-2xl font-light tabular-nums text-foreground">
              {servings}
            </span>
            <button
              onClick={() => adjust(0.5)}
              aria-label="Increase servings"
              disabled={servings >= ts || submitting}
              className="flex size-11 items-center justify-center rounded-full border border-input text-lg text-muted-foreground disabled:opacity-30"
            >
              +
            </button>
          </div>

          {/* Live preview */}
          <div className="mb-6 grid grid-cols-4 gap-2 rounded-lg bg-background p-3">
            <div className="text-center">
              <p className="text-xs text-muted-foreground">Cal</p>
              <p className="text-sm font-medium text-calories">{preview.calories}</p>
            </div>
            <div className="text-center">
              <p className="text-xs text-muted-foreground">Protein</p>
              <p className="text-sm font-medium text-protein">{preview.protein}g</p>
            </div>
            <div className="text-center">
              <p className="text-xs text-muted-foreground">Carbs</p>
              <p className="text-sm font-medium text-carbs">{preview.carbs}g</p>
            </div>
            <div className="text-center">
              <p className="text-xs text-muted-foreground">Fat</p>
              <p className="text-sm font-medium text-fat">{preview.fat}g</p>
            </div>
          </div>

          <Button
            onClick={handleConfirm}
            disabled={submitting}
            className="w-full bg-primary text-primary-foreground hover:bg-primary/90"
          >
            {submitting ? 'Adding...' : `Add ${servings} serving${servings !== 1 ? 's' : ''}`}
          </Button>
        </div>
      </DrawerContent>
    </Drawer>
  )
}
