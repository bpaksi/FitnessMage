'use client'

import { useState, useCallback } from 'react'
import { Copy, Droplets } from 'lucide-react'
import { toast } from 'sonner'
import { useMobileContext } from '@/contexts/mobile-context'
import { useDailyLog } from '@/hooks/use-daily-log'
import { useFavorites } from '@/hooks/use-favorites'
import { useDailySummary } from '@/hooks/use-daily-summary'
import { apiClient, getUserErrorMessage, isAuthLossError } from '@/lib/mobile/api-client'
import {
  applyOptimisticEntryDelete,
  applyOptimisticEntryEdit,
  applyOptimisticEntryMove,
  applyOptimisticSummaryAdd,
  runOptimisticMutation,
} from '@/lib/mobile/optimistic-log'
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

export default function TrackPage() {
  const { selectedDate, userSettings } = useMobileContext()
  const { entries, error: logError, isLoading, mutate: mutateLog } = useDailyLog(selectedDate)
  const { summary, mutate: mutateSummary } = useDailySummary(selectedDate)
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
      const previousEntries = entries
      const previousSummary = summary
      const { nextEntries, nextSummary } = applyOptimisticEntryEdit(
        previousEntries,
        previousSummary,
        id,
        servings,
        mealType,
      )

      const result = await runOptimisticMutation({
        applyOptimistic: () => {
          mutateLog(nextEntries, false)
          if (previousSummary !== undefined) {
            mutateSummary(nextSummary, false)
          }
        },
        rollback: () => {
          mutateLog(previousEntries, false)
          if (previousSummary !== undefined) {
            mutateSummary(previousSummary, false)
          }
        },
        execute: () =>
          apiClient(`/api/log/${id}`, {
            method: 'PATCH',
            body: { servings, meal_type: mealType },
          }),
        onSuccess: () => {
          setEditingEntry(null)
          void mutateLog()
          void mutateSummary()
        },
      })

      if (result.ok) {
        return { ok: true }
      }

      const authLoss = isAuthLossError(result.error)
      return {
        ok: false,
        isAuthLoss: authLoss,
        errorMessage: getUserErrorMessage(
          result.error,
          'Unable to save changes. Please try again.',
        ),
      }
    },
    [entries, summary, mutateLog, mutateSummary],
  )

  const handleMove = useCallback(
    async (id: string, targetMealType: MealType): Promise<SheetActionResult> => {
      vibrate()
      const previousEntries = entries
      const previousSummary = summary
      const { nextEntries, nextSummary } = applyOptimisticEntryMove(
        previousEntries,
        previousSummary,
        id,
        targetMealType,
      )

      const result = await runOptimisticMutation({
        applyOptimistic: () => {
          mutateLog(nextEntries, false)
          if (previousSummary !== undefined) {
            mutateSummary(nextSummary, false)
          }
        },
        rollback: () => {
          mutateLog(previousEntries, false)
          if (previousSummary !== undefined) {
            mutateSummary(previousSummary, false)
          }
        },
        execute: () =>
          apiClient(`/api/log/${id}`, {
            method: 'PATCH',
            body: { meal_type: targetMealType },
          }),
        onSuccess: () => {
          setMovingEntry(null)
          void mutateLog()
          void mutateSummary()
          toast.success(`Moved to ${MEAL_LABELS[targetMealType]}`)
        },
      })

      if (result.ok) {
        return { ok: true }
      }

      const authLoss = isAuthLossError(result.error)
      return {
        ok: false,
        isAuthLoss: authLoss,
        errorMessage: getUserErrorMessage(
          result.error,
          'Unable to move entry. Please try again.',
        ),
      }
    },
    [entries, summary, mutateLog, mutateSummary],
  )

  const handleDelete = useCallback(
    async function deleteEntry(entry: DailyLogEntry) {
      vibrate()
      setDeletingEntry(null)

      const previousEntries = entries
      const previousSummary = summary
      const { nextEntries, nextSummary } = applyOptimisticEntryDelete(
        previousEntries,
        previousSummary,
        entry,
      )

      const undoDelete = async () => {
        try {
          if (entry.food_id) {
            await apiClient('/api/log', {
              method: 'POST',
              body: {
                food_id: entry.food_id,
                date: entry.date || selectedDate,
                meal_type: entry.meal_type,
                servings: entry.servings,
              },
            })
          } else if (entry.meal_id) {
            await apiClient('/api/log', {
              method: 'POST',
              body: {
                meal_id: entry.meal_id,
                date: entry.date || selectedDate,
                meal_type: entry.meal_type,
                servings: entry.servings,
              },
            })
          }
          void mutateLog()
          void mutateSummary()
        } catch (err) {
          if (isAuthLossError(err)) return
          toast.error(getUserErrorMessage(err, 'Unable to restore entry. Please try again.'), {
            action: {
              label: 'Retry',
              onClick: () => {
                void undoDelete()
              },
            },
          })
        }
      }

      await runOptimisticMutation({
        applyOptimistic: () => {
          mutateLog(nextEntries, false)
          if (previousSummary !== undefined) {
            mutateSummary(nextSummary, false)
          }
        },
        rollback: () => {
          mutateLog(previousEntries, false)
          if (previousSummary !== undefined) {
            mutateSummary(previousSummary, false)
          }
        },
        execute: () => apiClient(`/api/log/${entry.id}`, { method: 'DELETE' }),
        onSuccess: () => {
          void mutateLog()
          void mutateSummary()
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
    [entries, summary, selectedDate, mutateLog, mutateSummary],
  )

  const handleCopyMeal = useCallback(
    async (
      sourceDate: string,
      sourceMealType: MealType,
      targetMealType: MealType,
    ): Promise<SheetActionResult> => {
      vibrate()
      try {
        await apiClient('/api/log/copy', {
          method: 'POST',
          body: {
            sourceDate,
            sourceMealType,
            targetDate: selectedDate,
            targetMealType,
          },
        })

        setCopyOpen(false)
        void mutateLog()
        void mutateSummary()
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
    [selectedDate, mutateLog, mutateSummary],
  )

  const handleAddWater = useCallback(
    async function addWater() {
      vibrate()
      const resolvedMealType = userSettings
        ? getMealTypeForTime(undefined, userSettings.meal_time_boundaries)
        : undefined
      const optimisticMealType = resolvedMealType ?? getMealTypeForTime()

      const optimisticEntry: DailyLogEntry = {
        id: `temp-water-${Date.now()}`,
        user_id: '',
        date: selectedDate,
        food_id: 'water',
        meal_id: null,
        meal_type: optimisticMealType,
        servings: 1,
        calories: 0,
        protein: 0,
        carbs: 0,
        fat: 0,
        logged_at: new Date().toISOString(),
        food: { id: 'water', name: 'Water', serving_size: '8 oz', brand: null },
      }

      const previousEntries = entries
      const previousSummary = summary

      await runOptimisticMutation({
        applyOptimistic: () => {
          mutateLog([...previousEntries, optimisticEntry], false)
          if (previousSummary !== undefined) {
            mutateSummary(applyOptimisticSummaryAdd(previousSummary, optimisticEntry), false)
          }
        },
        rollback: () => {
          mutateLog(previousEntries, false)
          if (previousSummary !== undefined) {
            mutateSummary(previousSummary, false)
          }
        },
        execute: () =>
          apiClient('/api/log/water', {
            method: 'POST',
            body: resolvedMealType
              ? { date: selectedDate, meal_type: resolvedMealType }
              : { date: selectedDate },
          }),
        onSuccess: () => {
          void mutateLog()
          void mutateSummary()
          toast.success('Water logged')
        },
        onFailure: (err) => {
          if (isAuthLossError(err)) return
          toast.error(getUserErrorMessage(err, 'Unable to log water. Please try again.'), {
            action: {
              label: 'Retry',
              onClick: () => {
                void addWater()
              },
            },
          })
        },
      })
    },
    [selectedDate, userSettings, entries, summary, mutateLog, mutateSummary],
  )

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

  const showLoadError = Boolean(logError && !isAuthLossError(logError))

  return (
    <div className="flex min-h-svh flex-col pb-20">
      <header
        className="space-y-3 px-4 pt-4"
        style={{ paddingTop: 'calc(env(safe-area-inset-top, 0px) + 16px)' }}
      >
        <div className="flex items-center justify-between">
          <h1 className="text-lg font-medium text-[#f8fafc]">Track</h1>
          <div className="flex items-center gap-2">
            <button
              onClick={() => void handleAddWater()}
              className="flex items-center gap-1.5 rounded-md px-2.5 py-1.5 text-xs text-[#38bdf8] transition-colors active:bg-[#0f172a]"
            >
              <Droplets size={14} />
              <span>+ Water</span>
            </button>
            <button
              onClick={() => setCopyOpen(true)}
              className="flex items-center gap-1.5 rounded-md px-2.5 py-1.5 text-xs text-[#3b82f6] transition-colors active:bg-[#0f172a]"
            >
              <Copy size={14} />
              <span>Copy from</span>
            </button>
          </div>
        </div>
        <DatePicker />
      </header>

      <main className="flex-1 px-4 pt-4">
        {showLoadError && (
          <RequestErrorBanner
            message={getUserErrorMessage(logError, 'Unable to load food log.')}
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
              <div key={i} className="h-16 animate-pulse rounded-lg bg-[#0f172a]" />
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
        <AlertDialogContent className="border-[#1e293b] bg-[#0f172a]">
          <AlertDialogHeader>
            <AlertDialogTitle className="text-[#f8fafc]">Delete entry?</AlertDialogTitle>
            <AlertDialogDescription className="text-[#64748b]">
              Remove {deletingEntry?.food?.name || deletingEntry?.meal?.name || 'this entry'} from your log.
            </AlertDialogDescription>
          </AlertDialogHeader>
          <AlertDialogFooter>
            <AlertDialogCancel className="border-[#1e293b] text-[#94a3b8]">Cancel</AlertDialogCancel>
            <AlertDialogAction
              onClick={() => deletingEntry && void handleDelete(deletingEntry)}
              className="bg-red-600 text-white hover:bg-red-700"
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
