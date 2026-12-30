'use client'

import { useState, useCallback, useEffect } from 'react'
import { useRouter } from 'next/navigation'
import { useMobileContext } from '@/contexts/mobile-context'
import { useDailySummary } from '@/hooks/use-daily-summary'
import { useDailyLog } from '@/hooks/use-daily-log'
import { apiClient, getUserErrorMessage, isAuthLossError } from '@/lib/mobile/api-client'
import { applyOptimisticSummaryAdd, runOptimisticMutation } from '@/lib/mobile/optimistic-log'
import { getLocalTimeHHMM } from '@/lib/utils/calendar-date'
import { getMealTypeForTime } from '@/lib/utils/meal-time'
import { toast } from 'sonner'
import { showUndoToast } from '@/components/mobile/undo-toast'
import { BottomNav } from '@/components/mobile/bottom-nav'
import { SavedTab } from '@/components/mobile/add/saved-tab'
import { RecentTab } from '@/components/mobile/add/recent-tab'
import { SearchTab } from '@/components/mobile/add/search-tab'
import { ScanTab } from '@/components/mobile/add/scan-tab'
import { ManualTab, type ManualFoodValues } from '@/components/mobile/add/manual-tab'
import { QuantityPicker } from '@/components/mobile/add/quantity-picker'
import { MealServingsPicker } from '@/components/mobile/add/meal-servings-picker'
import type { SheetActionResult } from '@/components/mobile/track/edit-entry-sheet'
import { Tabs, TabsContent, TabsList, TabsTrigger } from '@/components/ui/tabs'
import {
  Select,
  SelectContent,
  SelectItem,
  SelectTrigger,
  SelectValue,
} from '@/components/ui/select'
import type { Food } from '@/lib/types/food'
import type { Meal } from '@/lib/types/meal'
import type { MealType, DailyLogEntry } from '@/lib/types/log'

function vibrate() {
  if (typeof navigator !== 'undefined' && navigator.vibrate) {
    navigator.vibrate(50)
  }
}

export default function AddPage() {
  const router = useRouter()
  const { selectedDate, userSettings } = useMobileContext()
  const { summary, mutate } = useDailySummary(selectedDate)
  const { entries: logEntries, mutate: mutateLog } = useDailyLog(selectedDate)
  const [activeTab, setActiveTab] = useState('recent')
  const [localTimeHHMM, setLocalTimeHHMM] = useState(() => getLocalTimeHHMM())
  const [manualMealType, setManualMealType] = useState<MealType | null>(null)

  useEffect(() => {
    function syncTime() {
      const currentTime = getLocalTimeHHMM()
      setLocalTimeHHMM((prev) => (prev === currentTime ? prev : currentTime))
    }

    function handleVisibilityChange() {
      if (document.visibilityState === 'visible') {
        syncTime()
      }
    }

    document.addEventListener('visibilitychange', handleVisibilityChange)
    window.addEventListener('focus', syncTime)
    window.addEventListener('pageshow', syncTime)

    return () => {
      document.removeEventListener('visibilitychange', handleVisibilityChange)
      window.removeEventListener('focus', syncTime)
      window.removeEventListener('pageshow', syncTime)
    }
  }, [])

  const mealType =
    manualMealType ?? getMealTypeForTime(localTimeHHMM, userSettings?.meal_time_boundaries)
  const [quantityFood, setQuantityFood] = useState<Food | null>(null)
  const [selectedMeal, setSelectedMeal] = useState<Meal | null>(null)
  const [manualBarcode, setManualBarcode] = useState<string | undefined>()
  const [manualLoading, setManualLoading] = useState(false)
  const [manualError, setManualError] = useState<string | null>(null)
  const [pendingManualFood, setPendingManualFood] = useState<{
    key: string
    food: Food
  } | null>(null)

  const addFoodToLog = useCallback(
    async function logFood(
      food: Food,
      servings = 1,
      options?: { showErrorToast?: boolean },
    ): Promise<SheetActionResult> {
      vibrate()
      const showErrorToast = options?.showErrorToast ?? true

      // Persist barcode-scanned or USDA preview foods that haven't been saved yet
      let targetFood = food
      if (!targetFood.id) {
        try {
          targetFood = await apiClient<Food>('/api/foods/barcode', {
            method: 'POST',
            body: targetFood,
          })
        } catch (err) {
          const authLoss = isAuthLossError(err)
          const msg = getUserErrorMessage(err, 'Unable to save food. Please try again.')
          if (!authLoss && showErrorToast) {
            toast.error(msg, {
              action: {
                label: 'Retry',
                onClick: () => {
                  void logFood(food, servings, options)
                },
              },
            })
          }
          return { ok: false, errorMessage: msg, isAuthLoss: authLoss }
        }
      }

      const previousSummary = summary
      const previousEntries = logEntries

      const optimisticEntry: DailyLogEntry = {
        id: `temp-${Date.now()}`,
        user_id: '',
        date: selectedDate,
        food_id: targetFood.id,
        meal_id: null,
        meal_type: mealType,
        servings,
        calories: targetFood.calories * servings,
        protein: targetFood.protein * servings,
        carbs: targetFood.carbs * servings,
        fat: targetFood.fat * servings,
        logged_at: new Date().toISOString(),
        food: {
          id: targetFood.id,
          name: targetFood.name,
          serving_size: targetFood.serving_size,
          brand: targetFood.brand,
        },
      }

      const result = await runOptimisticMutation({
        applyOptimistic: () => {
          if (previousSummary !== undefined) {
            mutate(applyOptimisticSummaryAdd(previousSummary, optimisticEntry), false)
          }
          mutateLog([...previousEntries, optimisticEntry], false)
        },
        rollback: () => {
          if (previousSummary !== undefined) {
            mutate(previousSummary, false)
          }
          mutateLog(previousEntries, false)
        },
        execute: () =>
          apiClient<DailyLogEntry>('/api/log', {
            method: 'POST',
            body: { food_id: targetFood.id, date: selectedDate, meal_type: mealType, servings },
          }),
        onSuccess: (entry) => {
          void mutate()
          void mutateLog()
          showUndoToast(entry.id, targetFood.name, () => {
            void mutate()
            void mutateLog()
          })
          router.push('/track')
        },
      })

      if (result.ok) {
        return { ok: true }
      }

      const authLoss = isAuthLossError(result.error)
      const msg = getUserErrorMessage(result.error, 'Unable to log food. Please try again.')
      if (!authLoss && showErrorToast) {
        toast.error(msg, {
          action: {
            label: 'Retry',
            onClick: () => {
              void logFood(targetFood, servings, options)
            },
          },
        })
      }
      return { ok: false, errorMessage: msg, isAuthLoss: authLoss }
    },
    [selectedDate, mealType, summary, logEntries, mutate, mutateLog, router],
  )

  const addMealToLog = useCallback(
    async function logMeal(
      meal: Meal,
      servings: number,
      options?: { showErrorToast?: boolean },
    ): Promise<SheetActionResult> {
      vibrate()
      const showErrorToast = options?.showErrorToast ?? true

      // Calculate preview macros for optimistic update
      const ts = meal.total_servings || 1
      const mealTotals = meal.foods.reduce(
        (acc, mf) => ({
          calories: acc.calories + mf.food.calories * mf.servings,
          protein: acc.protein + mf.food.protein * mf.servings,
          carbs: acc.carbs + mf.food.carbs * mf.servings,
          fat: acc.fat + mf.food.fat * mf.servings,
        }),
        { calories: 0, protein: 0, carbs: 0, fat: 0 },
      )
      const macros = {
        calories: Math.round((mealTotals.calories / ts) * servings),
        protein: Math.round((mealTotals.protein / ts) * servings * 10) / 10,
        carbs: Math.round((mealTotals.carbs / ts) * servings * 10) / 10,
        fat: Math.round((mealTotals.fat / ts) * servings * 10) / 10,
      }

      const previousSummary = summary
      const previousEntries = logEntries

      const optimisticEntry: DailyLogEntry = {
        id: `temp-${Date.now()}`,
        user_id: '',
        date: selectedDate,
        food_id: null,
        meal_id: meal.id,
        meal_type: mealType,
        servings,
        ...macros,
        logged_at: new Date().toISOString(),
        meal: { id: meal.id, name: meal.name, total_servings: meal.total_servings },
      }

      const result = await runOptimisticMutation({
        applyOptimistic: () => {
          if (previousSummary !== undefined) {
            mutate(applyOptimisticSummaryAdd(previousSummary, optimisticEntry), false)
          }
          mutateLog([...previousEntries, optimisticEntry], false)
        },
        rollback: () => {
          if (previousSummary !== undefined) {
            mutate(previousSummary, false)
          }
          mutateLog(previousEntries, false)
        },
        execute: () =>
          apiClient<DailyLogEntry>('/api/log', {
            method: 'POST',
            body: { meal_id: meal.id, date: selectedDate, meal_type: mealType, servings },
          }),
        onSuccess: (entry) => {
          void mutate()
          void mutateLog()
          showUndoToast(entry.id, meal.name, () => {
            void mutate()
            void mutateLog()
          })
          router.push('/track')
        },
      })

      if (result.ok) {
        return { ok: true }
      }

      const authLoss = isAuthLossError(result.error)
      const msg = getUserErrorMessage(result.error, 'Unable to log meal. Please try again.')
      if (!authLoss && showErrorToast) {
        toast.error(msg, {
          action: {
            label: 'Retry',
            onClick: () => {
              void logMeal(meal, servings, options)
            },
          },
        })
      }
      return { ok: false, errorMessage: msg, isAuthLoss: authLoss }
    },
    [selectedDate, mealType, summary, logEntries, mutate, mutateLog, router],
  )

  async function retryPendingManualLog() {
    if (!pendingManualFood) return
    setManualLoading(true)
    setManualError(null)
    const logResult = await addFoodToLog(pendingManualFood.food, 1, { showErrorToast: false })
    setManualLoading(false)
    if (logResult.ok) {
      setPendingManualFood(null)
    } else if (!logResult.isAuthLoss) {
      setManualError(logResult.errorMessage ?? 'Unable to log food. Please try again.')
    }
  }

  async function handleManualSubmit(values: ManualFoodValues) {
    setManualLoading(true)
    setManualError(null)
    const payloadKey = JSON.stringify(values)
    try {
      const food =
        pendingManualFood && pendingManualFood.key === payloadKey
          ? pendingManualFood.food
          : await apiClient<Food>('/api/foods', {
              method: 'POST',
              body: values,
            })
      setPendingManualFood({ key: payloadKey, food })
      const logResult = await addFoodToLog(food, 1, { showErrorToast: false })
      if (logResult.ok) {
        setPendingManualFood(null)
      } else if (!logResult.isAuthLoss) {
        setManualError(logResult.errorMessage ?? 'Unable to log food. Please try again.')
      }
    } catch (err) {
      if (!isAuthLossError(err)) {
        const msg = getUserErrorMessage(err, 'Unable to create food. Please try again.')
        setManualError(msg)
        toast.error(msg, {
          action: {
            label: 'Retry',
            onClick: () => {
              void handleManualSubmit(values)
            },
          },
        })
      }
    } finally {
      setManualLoading(false)
    }
  }

  return (
    <div className="flex h-svh flex-col">
      {activeTab !== 'scan' && (
        <header
          className="shrink-0 space-y-3 px-4 pt-4"
          style={{ paddingTop: 'calc(env(safe-area-inset-top, 0px) + 16px)' }}
        >
          <h1 className="text-lg font-medium text-[#f8fafc]">Add Food</h1>
          <Select value={mealType} onValueChange={(v) => setManualMealType(v as MealType)}>
            <SelectTrigger className="w-full border-[#1e293b] bg-[#0f172a] text-[#f8fafc]">
              <SelectValue />
            </SelectTrigger>
            <SelectContent position="popper" side="bottom" className="border-[#1e293b] bg-[#0f172a]">
              <SelectItem value="breakfast" className="text-[#f8fafc]">Breakfast</SelectItem>
              <SelectItem value="lunch" className="text-[#f8fafc]">Lunch</SelectItem>
              <SelectItem value="dinner" className="text-[#f8fafc]">Dinner</SelectItem>
              <SelectItem value="snack" className="text-[#f8fafc]">Snack</SelectItem>
            </SelectContent>
          </Select>
        </header>
      )}

      <main className="flex-1 overflow-y-auto px-4 pb-20 pt-4" style={activeTab === 'scan' ? { paddingTop: 'calc(env(safe-area-inset-top, 0px) + 16px)' } : undefined}>
        <Tabs value={activeTab} onValueChange={setActiveTab}>
          {activeTab !== 'scan' && (
            <TabsList className="grid w-full grid-cols-5 bg-[#0f172a]">
              <TabsTrigger value="saved" className="text-xs data-[state=active]:bg-[#1e293b]">
                Saved
              </TabsTrigger>
              <TabsTrigger value="recent" className="text-xs data-[state=active]:bg-[#1e293b]">
                Recent
              </TabsTrigger>
              <TabsTrigger value="search" className="text-xs data-[state=active]:bg-[#1e293b]">
                Search
              </TabsTrigger>
              <TabsTrigger value="scan" className="text-xs data-[state=active]:bg-[#1e293b]">
                Scan
              </TabsTrigger>
              <TabsTrigger value="manual" className="text-xs data-[state=active]:bg-[#1e293b]">
                Manual
              </TabsTrigger>
            </TabsList>
          )}

          <TabsContent value="saved" className="mt-3">
            <SavedTab
              onSelectFood={(food) => setQuantityFood(food)}
              onQuickAddFood={(food) => {
                void addFoodToLog(food)
              }}
              onSelectMeal={(meal) => setSelectedMeal(meal)}
            />
          </TabsContent>

          <TabsContent value="recent" className="mt-3">
            <RecentTab
              onSelectFood={(food) => setQuantityFood(food)}
              onQuickAddFood={(food) => {
                void addFoodToLog(food)
              }}
            />
          </TabsContent>

          <TabsContent value="search" className="mt-3">
            <SearchTab
              active={activeTab === 'search'}
              onSelectFood={(food) => setQuantityFood(food)}
              onQuickAddFood={(food) => {
                void addFoodToLog(food)
              }}
            />
          </TabsContent>

          <TabsContent value="scan" className="mt-3">
            <ScanTab
              onAddFood={(food, servings) =>
                addFoodToLog(food, servings, { showErrorToast: false })
              }
              onManualEntry={(barcode) => {
                setManualBarcode(barcode)
                setActiveTab('manual')
              }}
              onCancel={() => setActiveTab('recent')}
            />
          </TabsContent>

          <TabsContent value="manual" className="mt-3">
            <ManualTab
              initialBarcode={manualBarcode}
              onSubmit={handleManualSubmit}
              loading={manualLoading}
              errorMessage={manualError}
              onRetry={pendingManualFood ? retryPendingManualLog : undefined}
            />
          </TabsContent>
        </Tabs>
      </main>

      <QuantityPicker
        food={quantityFood}
        open={!!quantityFood}
        onClose={() => setQuantityFood(null)}
        onConfirm={(food, servings) =>
          addFoodToLog(food, servings, { showErrorToast: false })
        }
      />

      <MealServingsPicker
        meal={selectedMeal}
        open={!!selectedMeal}
        onClose={() => setSelectedMeal(null)}
        onConfirm={(meal, servings) =>
          addMealToLog(meal, servings, { showErrorToast: false })
        }
      />

      <BottomNav />
    </div>
  )
}
