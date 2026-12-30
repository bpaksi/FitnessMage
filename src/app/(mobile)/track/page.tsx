'use client'

import { useState, useCallback } from 'react'
import { useSWRConfig } from 'swr'
import { Copy, Droplets } from 'lucide-react'
import { toast } from 'sonner'
import { useMobileContext } from '@/contexts/mobile-context'
import { useDailyLog } from '@/hooks/use-daily-log'
import { useFavorites } from '@/hooks/use-favorites'
import { useDailySummary } from '@/hooks/use-daily-summary'
import {
  apiClient,
  createIdempotencyKey,
  getUserErrorMessage,
  isAuthLossError,
} from '@/lib/mobile/api-client'
import {
  dailyLogKey,
  dailySummaryKey,
  executeOptimisticLogAdd,
  executeOptimisticLogDelete,
  executeOptimisticLogEdit,
  executeOptimisticLogMove,
  revalidateCacheKey,
  type SwrMutateLike,
} from '@/lib/mobile/optimistic-log'
import { canRetryRestore, restorePayload } from '@/lib/mobile/restore-payload'
import { getMealTypeForTime } from '@/lib/utils/meal-time'
import { BottomNav } from '@/components/mobile/bottom-nav'
import { DatePicker } from '@/components/mobile/date-picker'
import { RequestErrorBanner } from '@/components/mobile/request-error-banner'
import { MealGroup } from '@/components/mobile/track/meal-group'
import { FoodLogItem } from '@/components/mobile/track/food-log-item'
import { EditEntrySheet, type SheetActionResult } from '@/components/mobile/track/edit-entry-sheet'
import { MoveMealSheet } from '@/components/mobile/track/move-meal-sheet'
import { CopyMealSheet } from '@/components/mobile/track/copy-meal-sheet'
import {
  AlertDialog,
  AlertDialogAction,
  AlertDialogCancel,
  AlertDialogContent,
  AlertDialogDescription,
  AlertDialogFooter,
  AlertDialogHeader,
  AlertDialogTitle,
} from '@/components/ui/alert-dialog'
import type { DailyLogEntry, MealType } from '@/lib/types/log'

const MEAL_ORDER: MealType[] = ['breakfast', 'lunch', 'dinner', 'snack']

const MEAL_LABELS: Record<MealType, string> = {
  breakfast: 'Breakfast',
  lunch: 'Lunch',
  dinner: 'Dinner',
  snack: 'Snack',
}

function vibrate() {
  if (typeof navigator !== 'undefined' && navigator.vibrate) navigator.vibrate(50)
}

// Water is stored as servings of the 8 oz Water food, so one serving is one cup
const WATER_AMOUNTS = [
  { label: 'Cup', cups: 1 },
  { label: 'Half gallon', cups: 8 },
  { label: 'Gallon', cups: 16 },
]

export default function TrackPage() {
  const { cache, mutate: globalMutate } = useSWRConfig()
  const typedMutate = globalMutate as unknown as SwrMutateLike

  const { selectedDate, userSettings } = useMobileContext()
  const { entries, error: logError, isLoading, mutate: mutateLog } = useDailyLog(selectedDate)
  const { error: summaryError, mutate: mutateSummary } = useDailySummary(selectedDate)
  const { favorites, toggleFavorite } = useFavorites()

  const [editingEntry, setEditingEntry] = useState<DailyLogEntry | null>(null)
  const [deletingEntry, setDeletingEntry] = useState<DailyLogEntry | null>(null)
  const [movingEntry, setMovingEntry] = useState<DailyLogEntry | null>(null)
  const [copyOpen, setCopyOpen] = useState(false)

  const groupedEntries = MEAL_ORDER.reduce(
    (acc, meal) => {
      acc[meal] = entries.filter((e) => e.meal_type === meal)
      return acc
    },
    {} as Record<MealType, DailyLogEntry[]>,
  )

  const handleEditSave = useCallback(
    async (id: string, servings: number, mealType: MealType): Promise<SheetActionResult> => {
      vibrate()
      const targetDate = editingEntry?.date || selectedDate

      const result = await executeOptimisticLogEdit({
        cache,
        mutate: typedMutate,
        targetDate,
        entryId: id,
        servings,
        mealType,
        execute: () =>
          apiClient<DailyLogEntry>(`/api/log/${id}`, {
            method: 'PATCH',
            body: { servings, meal_type: mealType },
          }),
        onSuccess: () => {
          setEditingEntry(null)
        },
      })

      if (result.ok) {
        return { ok: true }
      }

      return {
        ok: false,
        isAuthLoss: isAuthLossError(result.error),
        errorMessage: getUserErrorMessage(
          result.error,
          'Unable to save changes. Please try again.',
        ),
      }
    },
    [cache, typedMutate, editingEntry, selectedDate],
  )

  const handleMove = useCallback(
    async (id: string, targetMealType: MealType): Promise<SheetActionResult> => {
      vibrate()
      const targetDate = movingEntry?.date || selectedDate

      const result = await executeOptimisticLogMove({
        cache,
        mutate: typedMutate,
        targetDate,
        entryId: id,
        targetMealType,
        execute: () =>
          apiClient<DailyLogEntry>(`/api/log/${id}`, {
            method: 'PATCH',
            body: { meal_type: targetMealType },
          }),
        onSuccess: () => {
          setMovingEntry(null)
          toast.success(`Moved to ${MEAL_LABELS[targetMealType]}`)
        },
      })

      if (result.ok) {
        return { ok: true }
      }

      return {
        ok: false,
        isAuthLoss: isAuthLossError(result.error),
        errorMessage: getUserErrorMessage(
          result.error,
          'Unable to move entry. Please try again.',
        ),
      }
    },
    [cache, typedMutate, movingEntry, selectedDate],
  )

  const handleDelete = useCallback(
    async function deleteEntry(entry: DailyLogEntry) {
      vibrate()
      setDeletingEntry(null)
      const targetDate = entry.date || selectedDate

      // Puts the same row back (time, type and values), so it is safe to retry
      const undoDelete = async () => {
        await executeOptimisticLogAdd({
          cache,
          mutate: typedMutate,
          targetDate,
          optimisticEntry: entry,
          execute: () =>
            apiClient<DailyLogEntry>('/api/log/restore', {
              method: 'POST',
              body: restorePayload(entry),
            }),
          onFailure: (err) => {
            if (isAuthLossError(err)) return
            // A missing food or meal stays missing, so offer no retry for it
            toast.error(getUserErrorMessage(err, 'Unable to restore entry. Please try again.'), {
              action: canRetryRestore(err)
                ? {
                    label: 'Retry',
                    onClick: () => {
                      void undoDelete()
                    },
                  }
                : undefined,
            })
          },
        })
      }

      await executeOptimisticLogDelete({
        cache,
        mutate: typedMutate,
        targetDate,
        entry,
        execute: () => apiClient(`/api/log/${entry.id}`, { method: 'DELETE' }),
        onSuccess: () => {
          toast(`Removed ${entry.food?.name || entry.meal?.name || 'entry'}`, {
            duration: 5000,
            action: {
              label: 'Undo',
              onClick: () => {
                void undoDelete()
              },
            },
          })
        },
        onFailure: (err) => {
          if (isAuthLossError(err)) return
          toast.error(getUserErrorMessage(err, 'Unable to delete entry. Please try again.'), {
            action: {
              label: 'Retry',
              onClick: () => {
                void deleteEntry(entry)
              },
            },
          })
        },
      })
    },
    [cache, typedMutate, selectedDate],
  )

  const handleCopyMeal = useCallback(
    async (
      sourceDate: string,
      sourceMealType: MealType,
      targetMealType: MealType,
      idempotencyKey?: string,
    ): Promise<SheetActionResult> => {
      vibrate()
      const targetDate = selectedDate
      try {
        await apiClient('/api/log/copy', {
          method: 'POST',
          idempotencyKey: idempotencyKey ?? createIdempotencyKey(),
          body: {
            sourceDate,
            sourceMealType,
            targetDate,
            targetMealType,
          },
        })

        setCopyOpen(false)
        revalidateCacheKey(typedMutate, dailyLogKey(targetDate))
        revalidateCacheKey(typedMutate, dailySummaryKey(targetDate))
        toast.success('Meal copied')
        return { ok: true }
      } catch (err) {
        return {
          ok: false,
          isAuthLoss: isAuthLossError(err),
          errorMessage: getUserErrorMessage(err, 'Unable to copy meal. Please try again.'),
        }
      }
    },
    [selectedDate, typedMutate],
  )

  const handleAddWater = useCallback(async ({ cups, label }: (typeof WATER_AMOUNTS)[number]) => {
    vibrate()
    const targetDate = selectedDate
    const resolvedMealType = userSettings
      ? getMealTypeForTime(undefined, userSettings.meal_time_boundaries)
      : undefined
    const optimisticMealType = resolvedMealType ?? getMealTypeForTime()
    const operationKey = createIdempotencyKey()

    const submitWater = async () => {
      const optimisticEntry: DailyLogEntry = {
        id: `temp-water-${operationKey}`,
        user_id: '',
        date: targetDate,
        food_id: 'water',
        meal_id: null,
        meal_type: optimisticMealType,
        servings: cups,
        calories: 0,
        protein: 0,
        carbs: 0,
        fat: 0,
        logged_at: new Date().toISOString(),
        food: { id: 'water', name: 'Water', serving_size: '8 oz', brand: null },
      }

      await executeOptimisticLogAdd({
        cache,
        mutate: typedMutate,
        targetDate,
        optimisticEntry,
        execute: () =>
          apiClient<DailyLogEntry>('/api/log/water', {
            method: 'POST',
            idempotencyKey: operationKey,
            body: resolvedMealType
              ? { date: targetDate, meal_type: resolvedMealType, servings: cups }
              : { date: targetDate, servings: cups },
          }),
        onSuccess: () => {
          toast.success(`${label} of water logged`)
        },
        onFailure: (err) => {
          if (isAuthLossError(err)) return
          toast.error(getUserErrorMessage(err, 'Unable to log water. Please try again.'), {
            action: {
              label: 'Retry',
              onClick: () => {
                void submitWater()
              },
            },
          })
        },
      })
    }

    await submitWater()
  }, [cache, typedMutate, selectedDate, userSettings])

  const handleToggleFavorite = useCallback(
    async function toggleEntryFavorite(entry: DailyLogEntry) {
      if (!entry.food_id) return
      const isFav = favorites.some((f) => f.id === entry.food_id)
      try {
        await toggleFavorite(entry.food_id, isFav)
      } catch (err) {
        if (isAuthLossError(err)) return
        toast.error(getUserErrorMessage(err, 'Unable to update favorite. Please try again.'), {
          action: {
            label: 'Retry',
            onClick: () => {
              void toggleEntryFavorite(entry)
            },
          },
        })
      }
    },
    [favorites, toggleFavorite],
  )

  const loadError =
    logError && !isAuthLossError(logError)
      ? logError
      : summaryError && !isAuthLossError(summaryError)
        ? summaryError
        : null

  return (
    <div className="flex min-h-svh flex-col pb-20">
      <header
        className="space-y-3 px-4 pt-4"
        style={{ paddingTop: 'calc(env(safe-area-inset-top, 0px) + 16px)' }}
      >
        <div className="flex flex-wrap items-center justify-between gap-2">
          <h1 className="text-lg font-medium text-foreground">Track</h1>
          <div className="flex items-center gap-2">
            <button
              onClick={() => setCopyOpen(true)}
              className="flex min-h-11 items-center gap-1.5 rounded-md px-2.5 py-1.5 text-xs text-primary transition-colors active:bg-card"
            >
              <Copy size={14} />
              <span>Copy from</span>
            </button>
          </div>
        </div>

        <div role="group" aria-label="Add water" className="flex items-center gap-2">
          <Droplets size={14} aria-hidden="true" className="text-water" />
          {WATER_AMOUNTS.map((amount) => (
            <button
              key={amount.cups}
              type="button"
              onClick={() => void handleAddWater(amount)}
              className="min-h-11 flex-1 rounded-md border border-input px-2 text-xs text-water transition-colors active:bg-card"
            >
              + {amount.label}
            </button>
          ))}
        </div>
        <DatePicker />
      </header>

      <main className="flex-1 px-4 pt-4">
        {loadError && (
          <RequestErrorBanner
            message={getUserErrorMessage(loadError, 'Unable to load food log.')}
            onRetry={() => {
              void mutateLog()
              void mutateSummary()
            }}
            className="mb-4"
          />
        )}

        {isLoading && entries.length === 0 ? (
          <div className="space-y-4">
            {[1, 2, 3, 4].map((i) => (
              <div key={i} className="h-16 animate-pulse rounded-lg bg-card" />
            ))}
          </div>
        ) : (
          <div className="space-y-3">
            {MEAL_ORDER.map((meal) => (
              <MealGroup
                key={meal}
                mealType={meal}
                entries={groupedEntries[meal]}
              >
                {groupedEntries[meal].map((entry) => (
                  <FoodLogItem
                    key={entry.id}
                    entry={entry}
                    isFavorite={entry.food_id ? favorites.some((f) => f.id === entry.food_id) : false}
                    onEditEntry={setEditingEntry}
                    onToggleFavorite={(e) => {
                      void handleToggleFavorite(e)
                    }}
                    onMove={setMovingEntry}
                    onDelete={setDeletingEntry}
                  />
                ))}
              </MealGroup>
            ))}
          </div>
        )}
      </main>

      {/* Sheets */}
      <EditEntrySheet
        entry={editingEntry}
        open={!!editingEntry}
        onClose={() => setEditingEntry(null)}
        onSave={handleEditSave}
      />

      <MoveMealSheet
        entry={movingEntry}
        open={!!movingEntry}
        onClose={() => setMovingEntry(null)}
        onMove={handleMove}
      />

      <CopyMealSheet
        key={selectedDate}
        targetDate={selectedDate}
        open={copyOpen}
        onClose={() => setCopyOpen(false)}
        onCopy={handleCopyMeal}
      />

      {/* Delete confirmation */}
      <AlertDialog open={!!deletingEntry} onOpenChange={(o) => !o && setDeletingEntry(null)}>
        <AlertDialogContent className="border-border bg-card">
          <AlertDialogHeader>
            <AlertDialogTitle className="text-foreground">Delete entry?</AlertDialogTitle>
            <AlertDialogDescription className="text-muted-foreground">
              Remove {deletingEntry?.food?.name || deletingEntry?.meal?.name || 'this entry'} from your log.
            </AlertDialogDescription>
          </AlertDialogHeader>
          <AlertDialogFooter>
            <AlertDialogCancel className="text-muted-foreground">Cancel</AlertDialogCancel>
            <AlertDialogAction
              onClick={() => deletingEntry && void handleDelete(deletingEntry)}
              className="bg-destructive text-destructive-foreground hover:bg-destructive/90"
            >
              Delete
            </AlertDialogAction>
          </AlertDialogFooter>
        </AlertDialogContent>
      </AlertDialog>

      <BottomNav />
    </div>
  )
}
