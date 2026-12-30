'use client'

import { useState } from 'react'
import { Drawer, DrawerContent, DrawerHeader, DrawerTitle } from '@/components/ui/drawer'
import {
  Select,
  SelectContent,
  SelectItem,
  SelectTrigger,
  SelectValue,
} from '@/components/ui/select'
import { Button } from '@/components/ui/button'
import { AmountInput } from '@/components/mobile/amount-input'
import { scaleLogEntry } from '@/lib/utils/log-scale'
import { RequestErrorBanner } from '@/components/mobile/request-error-banner'
import type { DailyLogEntry, MealType } from '@/lib/types/log'

export interface SheetActionResult {
  ok: boolean
  errorMessage?: string
  isAuthLoss?: boolean
}

interface EditEntrySheetProps {
  entry: DailyLogEntry | null
  open: boolean
  onClose: () => void
  onSave: (id: string, servings: number, mealType: MealType) => Promise<SheetActionResult>
}

export function EditEntrySheet({ entry, open, onClose, onSave }: EditEntrySheetProps) {
  const [servings, setServings] = useState(entry?.servings ?? 1)
  const [mealType, setMealType] = useState<MealType>(entry?.meal_type ?? 'snack')
  const [prevEntryId, setPrevEntryId] = useState<string | null>(entry?.id ?? null)
  const [saving, setSaving] = useState(false)
  const [error, setError] = useState<string | null>(null)

  const currentEntryId = entry?.id ?? null
  if (currentEntryId !== prevEntryId) {
    setPrevEntryId(currentEntryId)
    setError(null)
    if (entry) {
      setServings(entry.servings)
      setMealType(entry.meal_type)
    }
  }

  if (!entry) return null

  // Same scaling as the save, so the preview matches what gets stored
  const previewCals = Math.round(scaleLogEntry(entry, servings).calories)

  // Use the food's serving_size for amount mode; meals fall back to servings stepper
  const servingSizeForInput = entry.food?.serving_size ?? null

  async function handleSave() {
    if (!entry || saving || servings <= 0) return
    setSaving(true)
    setError(null)
    const result = await onSave(entry.id, servings, mealType)
    setSaving(false)
    if (!result.ok && !result.isAuthLoss) {
      setError(result.errorMessage ?? 'Unable to save changes. Please try again.')
    }
  }

  return (
    <Drawer open={open} onOpenChange={(o) => !o && !saving && onClose()}>
      <DrawerContent className="border-border bg-card">
        <DrawerHeader>
          <DrawerTitle className="text-foreground">Edit Entry</DrawerTitle>
        </DrawerHeader>
        <div className="space-y-4 px-4 pb-8">
          {error && (
            <RequestErrorBanner message={error} onRetry={handleSave} retrying={saving} />
          )}

          {/* Amount / servings */}
          <AmountInput
            foodKey={entry.food ? `${entry.food.name}|${entry.food.brand ?? ''}` : undefined}
            servingSize={servingSizeForInput}
            servings={servings}
            onServingsChange={setServings}
          />

          <p className="text-center text-sm text-muted-foreground">{previewCals} cal</p>

          {/* Meal type */}
          <Select value={mealType} onValueChange={(v) => setMealType(v as MealType)}>
            <SelectTrigger aria-label="Meal" className="bg-background text-foreground">
              <SelectValue />
            </SelectTrigger>
            <SelectContent className="border-border bg-card">
              <SelectItem value="breakfast" className="text-foreground">Breakfast</SelectItem>
              <SelectItem value="lunch" className="text-foreground">Lunch</SelectItem>
              <SelectItem value="dinner" className="text-foreground">Dinner</SelectItem>
              <SelectItem value="snack" className="text-foreground">Snack</SelectItem>
            </SelectContent>
          </Select>

          <Button
            onClick={handleSave}
            disabled={saving || servings <= 0}
            className="w-full bg-primary text-primary-foreground hover:bg-primary/90"
          >
            {saving ? 'Saving...' : 'Save Changes'}
          </Button>
        </div>
      </DrawerContent>
    </Drawer>
  )
}
