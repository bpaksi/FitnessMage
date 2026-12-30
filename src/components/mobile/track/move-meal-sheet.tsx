'use client'

import { useState } from 'react'
import { Sun, CloudSun, Moon, Apple } from 'lucide-react'
import { Drawer, DrawerContent, DrawerHeader, DrawerTitle } from '@/components/ui/drawer'
import { RequestErrorBanner } from '@/components/mobile/request-error-banner'
import type { SheetActionResult } from './edit-entry-sheet'
import type { DailyLogEntry, MealType } from '@/lib/types/log'

const MEAL_ORDER: MealType[] = ['breakfast', 'lunch', 'dinner', 'snack']

const MEAL_LABELS: Record<MealType, string> = {
  breakfast: 'Breakfast',
  lunch: 'Lunch',
  dinner: 'Dinner',
  snack: 'Snack',
}

const MEAL_ICONS: Record<MealType, React.ReactNode> = {
  breakfast: <Sun size={18} className="text-primary" />,
  lunch: <CloudSun size={18} className="text-carbs" />,
  dinner: <Moon size={18} className="text-supplement" />,
  snack: <Apple size={18} className="text-success" />,
}

interface MoveMealSheetProps {
  entry: DailyLogEntry | null
  open: boolean
  onClose: () => void
  onMove: (id: string, targetMealType: MealType) => Promise<SheetActionResult>
}

export function MoveMealSheet({ entry, open, onClose, onMove }: MoveMealSheetProps) {
  const [movingTo, setMovingTo] = useState<MealType | null>(null)
  const [lastTarget, setLastTarget] = useState<MealType | null>(null)
  const [error, setError] = useState<string | null>(null)
  const [prevEntryId, setPrevEntryId] = useState<string | null>(entry?.id ?? null)

  const currentEntryId = entry?.id ?? null
  if (currentEntryId !== prevEntryId) {
    setPrevEntryId(currentEntryId)
    setError(null)
    setLastTarget(null)
  }

  if (!entry) return null

  const foodName = entry.meal
    ? entry.meal.name
    : entry.food
      ? `${entry.food.name}${entry.food.serving_size ? ` (${entry.food.serving_size})` : ''}`
      : 'this entry'

  async function handleSelect(targetMealType: MealType) {
    if (!entry || movingTo) return
    setMovingTo(targetMealType)
    setLastTarget(targetMealType)
    setError(null)
    const result = await onMove(entry.id, targetMealType)
    setMovingTo(null)
    if (!result.ok && !result.isAuthLoss) {
      setError(result.errorMessage ?? 'Unable to move entry. Please try again.')
    }
  }

  return (
    <Drawer open={open} onOpenChange={(o) => !o && !movingTo && onClose()}>
      <DrawerContent className="border-border bg-card">
        <DrawerHeader>
          <DrawerTitle className="text-foreground">Move to...</DrawerTitle>
        </DrawerHeader>
        <div className="space-y-2 px-4 pb-8">
          <p className="pb-1 text-xs text-muted-foreground">
            Move {foodName} to another meal
          </p>

          {error && (
            <RequestErrorBanner
              message={error}
              onRetry={lastTarget ? () => void handleSelect(lastTarget) : undefined}
              retrying={movingTo !== null}
              className="mb-2"
            />
          )}

          {MEAL_ORDER.filter((m) => m !== entry.meal_type).map((meal) => (
            <button
              key={meal}
              disabled={movingTo !== null}
              onClick={() => void handleSelect(meal)}
              className="flex w-full items-center gap-3 rounded-lg bg-background px-4 py-3 text-left transition-colors active:bg-secondary disabled:opacity-50"
            >
              {MEAL_ICONS[meal]}
              <span className="text-sm text-foreground">
                {movingTo === meal ? `Moving to ${MEAL_LABELS[meal]}...` : MEAL_LABELS[meal]}
              </span>
            </button>
          ))}
        </div>
      </DrawerContent>
    </Drawer>
  )
}
