'use client'

import { useState } from 'react'
import { Drawer, DrawerContent, DrawerHeader, DrawerTitle } from '@/components/ui/drawer'
import { Button } from '@/components/ui/button'
import { AmountInput, getAmountLabel } from '@/components/mobile/amount-input'
import type { Food } from '@/lib/types/food'

interface QuantityPickerProps {
  food: Food | null
  open: boolean
  onClose: () => void
  onConfirm: (food: Food, servings: number) => void
}

export function QuantityPicker({ food, open, onClose, onConfirm }: QuantityPickerProps) {
  const [servings, setServings] = useState(1)

  if (!food) return null

  const previewCalories = Math.round(food.calories * servings)
  const previewProtein = Math.round(food.protein * servings * 10) / 10
  const previewCarbs = Math.round(food.carbs * servings * 10) / 10
  const previewFat = Math.round(food.fat * servings * 10) / 10

  return (
    <Drawer open={open} onOpenChange={(o) => !o && onClose()}>
      <DrawerContent className="border-border bg-card">
        <DrawerHeader>
          <DrawerTitle className="text-foreground">
            {food.name} {food.serving_size && `(${food.serving_size})`}
          </DrawerTitle>
        </DrawerHeader>
        <div className="px-4 pb-8">
          {/* Quantity control */}
          <AmountInput
            servingSize={food.serving_size}
            servings={servings}
            onServingsChange={setServings}
          />

          {/* Live preview */}
          <div className="mb-6 grid grid-cols-4 gap-2 rounded-lg bg-background p-3">
            <div className="text-center">
              <p className="text-xs text-muted-foreground">Cal</p>
              <p className="text-sm font-medium text-calories">{previewCalories}</p>
            </div>
            <div className="text-center">
              <p className="text-xs text-muted-foreground">Protein</p>
              <p className="text-sm font-medium text-protein">{previewProtein}g</p>
            </div>
            <div className="text-center">
              <p className="text-xs text-muted-foreground">Carbs</p>
              <p className="text-sm font-medium text-carbs">{previewCarbs}g</p>
            </div>
            <div className="text-center">
              <p className="text-xs text-muted-foreground">Fat</p>
              <p className="text-sm font-medium text-fat">{previewFat}g</p>
            </div>
          </div>

          <Button
            onClick={() => {
              onConfirm(food, servings)
              setServings(1)
            }}
            className="w-full bg-primary text-primary-foreground hover:bg-primary/90"
          >
            Add {getAmountLabel(food.serving_size, servings)}
          </Button>
        </div>
      </DrawerContent>
    </Drawer>
  )
}
