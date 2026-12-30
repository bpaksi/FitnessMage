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
  breakfast: <Sun size={18} className="text-amber-400" />,
  lunch: <CloudSun size={18} className="text-sky-400" />,
  dinner: <Moon size={18} className="text-indigo-400" />,
  snack: <Apple size={18} className="text-emerald-400" />,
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
      <DrawerContent className="border-[#1e293b] bg-[#0f172a]">
        <DrawerHeader>
          <DrawerTitle className="text-[#f8fafc]">Move to...</DrawerTitle>
        </DrawerHeader>
        <div className="space-y-2 px-4 pb-8">
          <p className="pb-1 text-xs text-[#64748b]">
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
              className="flex w-full items-center gap-3 rounded-lg bg-[#020817] px-4 py-3 text-left transition-colors active:bg-[#1e293b] disabled:opacity-50"
            >
              {MEAL_ICONS[meal]}
              <span className="text-sm text-[#f8fafc]">
                {movingTo === meal ? `Moving to ${MEAL_LABELS[meal]}...` : MEAL_LABELS[meal]}
              </span>
            </button>
          ))}
        </div>
      </DrawerContent>
    </Drawer>
  )
}
