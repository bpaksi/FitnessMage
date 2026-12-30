'use client'

import { Sun, CloudSun, Moon, Apple } from 'lucide-react'
import { Drawer, DrawerContent, DrawerHeader, DrawerTitle } from '@/components/ui/drawer'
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
  onMove: (id: string, targetMealType: MealType) => void
}

export function MoveMealSheet({ entry, open, onClose, onMove }: MoveMealSheetProps) {
  if (!entry) return null

  const foodName = entry.meal
    ? entry.meal.name
    : entry.food
      ? `${entry.food.name}${entry.food.serving_size ? ` (${entry.food.serving_size})` : ''}`
      : 'this entry'

  return (
    <Drawer open={open} onOpenChange={(o) => !o && onClose()}>
      <DrawerContent className="border-border bg-card">
        <DrawerHeader>
          <DrawerTitle className="text-foreground">Move to...</DrawerTitle>
        </DrawerHeader>
        <div className="space-y-2 px-4 pb-8">
          <p className="pb-1 text-xs text-muted-foreground">
            Move {foodName} to another meal
          </p>
          {MEAL_ORDER.filter((m) => m !== entry.meal_type).map((meal) => (
            <button
              key={meal}
              onClick={() => onMove(entry.id, meal)}
              className="flex w-full items-center gap-3 rounded-lg bg-background px-4 py-3 text-left transition-colors active:bg-secondary"
            >
              {MEAL_ICONS[meal]}
              <span className="text-sm text-foreground">{MEAL_LABELS[meal]}</span>
            </button>
          ))}
        </div>
      </DrawerContent>
    </Drawer>
  )
}
