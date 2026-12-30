'use client'

import { useState, useRef } from 'react'
import { Drawer, DrawerContent, DrawerHeader, DrawerTitle } from '@/components/ui/drawer'
import { Button } from '@/components/ui/button'
import { AmountInput, getAmountLabel } from '@/components/mobile/amount-input'
import { RequestErrorBanner } from '@/components/mobile/request-error-banner'
import { createIdempotencyKey } from '@/lib/mobile/api-client'
import type { SheetActionResult } from '@/components/mobile/track/edit-entry-sheet'
import type { Food } from '@/lib/types/food'
import type { MealType } from '@/lib/types/log'

interface QuantityPickerProps {
  food: Food | null
  targetDate: string
  mealType: MealType
  open: boolean
  onClose: () => void
  onConfirm: (food: Food, servings: number, idempotencyKey?: string) => Promise<SheetActionResult>
}

export function QuantityPicker({
  food,
  targetDate,
  mealType,
  open,
  onClose,
  onConfirm,
}: QuantityPickerProps) {
  const [servings, setServings] = useState(1)
  const [submitting, setSubmitting] = useState(false)
  const [error, setError] = useState<string | null>(null)
  const [prevFoodKey, setPrevFoodKey] = useState<string | null>(null)
  const operationRef = useRef<{ signature: string; key: string } | null>(null)

  const currentFoodKey = food ? `${food.id}|${food.name}|${food.serving_size}` : null
  if (currentFoodKey !== prevFoodKey) {
    setPrevFoodKey(currentFoodKey)
    setError(null)
    if (food) {
      setServings(1)
    }
  }

  if (!food) return null

  const previewCalories = Math.round(food.calories * servings)
  const previewProtein = Math.round(food.protein * servings * 10) / 10
  const previewCarbs = Math.round(food.carbs * servings * 10) / 10
  const previewFat = Math.round(food.fat * servings * 10) / 10

  async function handleConfirm() {
    if (!food || submitting) return
    const signature = `${food.id}|${food.name}|${servings}|${targetDate}|${mealType}`
    if (!operationRef.current || operationRef.current.signature !== signature) {
      operationRef.current = { signature, key: createIdempotencyKey() }
    }
    setSubmitting(true)
    setError(null)
    const result = await onConfirm(food, servings, operationRef.current.key)
    setSubmitting(false)
    if (result.ok) {
      operationRef.current = null
      setServings(1)
      onClose()
    } else if (!result.isAuthLoss) {
      setError(result.errorMessage ?? 'Unable to log food. Please try again.')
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
      <DrawerContent className="border-[#1e293b] bg-[#0f172a]">
        <DrawerHeader>
          <DrawerTitle className="text-[#f8fafc]">
            {food.name} {food.serving_size && `(${food.serving_size})`}
          </DrawerTitle>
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

          {/* Quantity control */}
          <AmountInput
            servingSize={food.serving_size}
            servings={servings}
            onServingsChange={setServings}
          />

          {/* Live preview */}
          <div className="mb-6 grid grid-cols-4 gap-2 rounded-lg bg-[#020817] p-3">
            <div className="text-center">
              <p className="text-xs text-[#64748b]">Cal</p>
              <p className="text-sm font-medium text-[#22c55e]">{previewCalories}</p>
            </div>
            <div className="text-center">
              <p className="text-xs text-[#64748b]">Protein</p>
              <p className="text-sm font-medium text-[#ef4444]">{previewProtein}g</p>
            </div>
            <div className="text-center">
              <p className="text-xs text-[#64748b]">Carbs</p>
              <p className="text-sm font-medium text-[#3b82f6]">{previewCarbs}g</p>
            </div>
            <div className="text-center">
              <p className="text-xs text-[#64748b]">Fat</p>
              <p className="text-sm font-medium text-[#eab308]">{previewFat}g</p>
            </div>
          </div>

          <Button
            onClick={handleConfirm}
            disabled={submitting}
            className="w-full bg-[#3b82f6] text-white hover:bg-[#2563eb]"
          >
            {submitting ? 'Adding...' : `Add ${getAmountLabel(food.serving_size, servings)}`}
          </Button>
        </div>
      </DrawerContent>
    </Drawer>
  )
}
