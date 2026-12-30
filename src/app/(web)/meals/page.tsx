'use client'

import { useEffect, useRef, useState } from 'react'
import { Plus, UtensilsCrossed, Pencil, Trash2, ChevronRight } from 'lucide-react'
import { toast } from 'sonner'
import { Button } from '@/components/ui/button'
import { Card, CardContent, CardHeader, CardTitle } from '@/components/ui/card'
import {
  AlertDialog,
  AlertDialogAction,
  AlertDialogCancel,
  AlertDialogContent,
  AlertDialogDescription,
  AlertDialogFooter,
  AlertDialogHeader,
  AlertDialogTitle,
  AlertDialogTrigger,
} from '@/components/ui/alert-dialog'
import { MealEditor, type SelectedFood } from '@/components/web/meal-editor'
import { FoodPicker } from '@/components/web/food-picker'
import type { Meal } from '@/lib/types/meal'
import type { Food } from '@/lib/types/food'

type View = 'list' | 'meal-editor' | 'food-picker'

export default function MealsPage() {
  const [meals, setMeals] = useState<Meal[]>([])
  const [loading, setLoading] = useState(true)

  // View state
  const [view, setView] = useState<View>('list')
  const [editingMeal, setEditingMeal] = useState<Meal | null>(null)

  const [newMealId, setNewMealId] = useState<string>()
  // Changes whenever an editor is opened or left, to drop a late food save
  const editorSession = useRef(0)
  const [sessionKey, setSessionKey] = useState(0)
  // The session whose food is being stored, so another one is not blocked by it
  const addingIn = useRef<number | null>(null)
  const [addingFood, setAddingFood] = useState(false)
  // Counted, as a second manual food can be submitted before the first returns
  const [creatingFoods, setCreatingFoods] = useState(0)
  const [savingMeal, setSavingMeal] = useState(false)

  // Lifted meal editor state (persists across view switches)
  const [mealName, setMealName] = useState('')
  const [mealTotalServings, setMealTotalServings] = useState(1)
  const [mealFoods, setMealFoods] = useState<SelectedFood[]>([])

  useEffect(() => {
    (async () => {
      const res = await fetch('/api/meals')
      if (res.ok) setMeals(await res.json())
      setLoading(false)
    })()
  }, [])

  async function fetchMeals() {
    const res = await fetch('/api/meals')
    if (res.ok) setMeals(await res.json())
  }

  async function deleteMeal(id: string) {
    const res = await fetch(`/api/meals/${id}`, { method: 'DELETE' })
    if (res.ok) {
      toast.success('Meal deleted')
      fetchMeals()
    } else {
      const body = (await res.json().catch(() => null)) as { error?: string } | null
      toast.error(body?.error ?? 'Failed to delete meal')
    }
  }

  function newSession() {
    editorSession.current += 1
    setSessionKey(editorSession.current)
    setAddingFood(false)
    setCreatingFoods(0)
  }

  function openCreateMeal() {
    newSession()
    // Unavailable outside secure contexts; the server then picks the id
    setNewMealId(crypto.randomUUID?.())
    setEditingMeal(null)
    setMealName('')
    setMealTotalServings(1)
    setMealFoods([])
    setView('meal-editor')
  }

  function openEditMeal(meal: Meal) {
    newSession()
    setEditingMeal(meal)
    setMealName(meal.name)
    setMealTotalServings(meal.total_servings || 1)
    setMealFoods(meal.foods.map((mf) => ({ food: mf.food, servings: mf.servings })))
    setView('meal-editor')
  }

  function closeEditor() {
    newSession()
    setView('list')
  }

  function handleMealSaved() {
    fetchMeals()
    closeEditor()
  }

  // `session` is the editor the picker belonged to, so a late manual entry is dropped
  async function handleFoodSelected(food: Food, session: number) {
    if (session !== editorSession.current || addingIn.current === session) return
    addingIn.current = session
    setAddingFood(true)
    try {
      // A search result from an external database has no id until it is saved
      const saved = food.id ? food : await savePreview(food)
      if (!saved || session !== editorSession.current) return
      setMealFoods((prev) => [...prev, { food: saved, servings: 1 }])
      setView('meal-editor')
    } finally {
      if (addingIn.current === session) addingIn.current = null
      if (session === editorSession.current) setAddingFood(false)
    }
  }

  /** Returns the stored food, or null after telling the user it was not saved. */
  async function savePreview(preview: Food): Promise<Food | null> {
    const failed = 'Unable to add this food. Please try again.'
    try {
      const res = await fetch('/api/foods/barcode', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify(preview),
      })
      const body = await res.json().catch(() => null)
      if (res.ok && body?.id) return body as Food
      toast.error(body?.error || failed)
    } catch {
      toast.error(failed)
    }
    return null
  }

  const mealBreadcrumbLabel = editingMeal ? `Edit: ${editingMeal.name}` : 'Create Meal'

  if (loading) {
    return (
      <div className="flex h-full items-center justify-center">
        <div className="h-8 w-8 animate-spin rounded-full border-2 border-primary border-t-transparent" />
      </div>
    )
  }

  return (
    <div className="mx-auto max-w-4xl space-y-8">
      {/* Breadcrumb navigation */}
      <nav className="flex items-center gap-1.5 text-sm">
        {view === 'list' ? (
          <h1 className="text-2xl font-light tracking-tight text-foreground">Saved Meals</h1>
        ) : (
          <>
            <button
              onClick={closeEditor}
              // Leaving mid-save would discard the edits if the save then failed
              disabled={savingMeal}
              className="text-muted-foreground hover:text-foreground transition-colors disabled:opacity-50"
            >
              Saved Meals
            </button>
            <ChevronRight className="h-3.5 w-3.5 text-muted-foreground" />
            {view === 'meal-editor' ? (
              <span className="text-foreground">{mealBreadcrumbLabel}</span>
            ) : (
              <>
                <button
                  onClick={() => setView('meal-editor')}
                  className="text-muted-foreground hover:text-foreground transition-colors"
                >
                  {mealBreadcrumbLabel}
                </button>
                <ChevronRight className="h-3.5 w-3.5 text-muted-foreground" />
                <span className="text-foreground">Add Food</span>
              </>
            )}
          </>
        )}
      </nav>

      {/* Views */}
      {view === 'list' && (
        <section>
          <div className="mb-4 flex items-center justify-between">
            <div />
            <Button onClick={openCreateMeal} className="bg-primary text-primary-foreground hover:bg-primary/90">
              <Plus className="mr-1 h-4 w-4" />
              New Meal
            </Button>
          </div>

          {meals.length === 0 ? (
            <Card className="border-border bg-card">
              <CardContent className="flex flex-col items-center gap-3 py-12">
                <UtensilsCrossed className="h-10 w-10 text-muted-foreground" />
                <p className="text-sm text-muted-foreground">No saved meals yet</p>
                <Button onClick={openCreateMeal} className="bg-primary text-primary-foreground hover:bg-primary/90">
                  Create Your First Meal
                </Button>
              </CardContent>
            </Card>
          ) : (
            <div className="grid gap-4 sm:grid-cols-2">
              {meals.map((meal) => {
                const totals = meal.foods.reduce(
                  (acc, mf) => ({
                    calories: acc.calories + Math.round(mf.food.calories * mf.servings),
                    protein: acc.protein + Math.round(mf.food.protein * mf.servings * 10) / 10,
                    carbs: acc.carbs + Math.round(mf.food.carbs * mf.servings * 10) / 10,
                    fat: acc.fat + Math.round(mf.food.fat * mf.servings * 10) / 10,
                  }),
                  { calories: 0, protein: 0, carbs: 0, fat: 0 },
                )

                return (
                  <Card key={meal.id} className="border-border bg-card">
                    <CardHeader className="flex flex-row items-start justify-between pb-2">
                      <div>
                        <CardTitle className="text-base text-foreground">{meal.name}</CardTitle>
                        {meal.total_servings > 1 && (
                          <p className="text-xs text-muted-foreground">Makes {meal.total_servings} servings</p>
                        )}
                      </div>
                      <div className="flex gap-1">
                        <Button
                          variant="ghost"
                          size="sm"
                          onClick={() => openEditMeal(meal)}
                          aria-label={`Edit ${meal.name}`}
                          className="size-11 p-0 text-muted-foreground hover:text-foreground"
                        >
                          <Pencil className="h-3.5 w-3.5" />
                        </Button>
                        <AlertDialog>
                          <AlertDialogTrigger asChild>
                            <Button
                              variant="ghost"
                              size="sm"
                              aria-label={`Delete ${meal.name}`}
                              className="size-11 p-0 text-destructive hover:bg-destructive/10 hover:text-destructive"
                            >
                              <Trash2 className="h-3.5 w-3.5" />
                            </Button>
                          </AlertDialogTrigger>
                          <AlertDialogContent className="border-border bg-card">
                            <AlertDialogHeader>
                              <AlertDialogTitle className="text-foreground">Delete Meal?</AlertDialogTitle>
                              <AlertDialogDescription className="text-muted-foreground">
                                This will permanently delete &quot;{meal.name}&quot;. This action cannot be undone.
                              </AlertDialogDescription>
                            </AlertDialogHeader>
                            <AlertDialogFooter>
                              <AlertDialogCancel className="text-muted-foreground">Cancel</AlertDialogCancel>
                              <AlertDialogAction
                                onClick={() => deleteMeal(meal.id)}
                                className="bg-destructive text-destructive-foreground hover:bg-destructive/90"
                              >
                                Delete
                              </AlertDialogAction>
                            </AlertDialogFooter>
                          </AlertDialogContent>
                        </AlertDialog>
                      </div>
                    </CardHeader>
                    <CardContent>
                      <div className="mb-3 space-y-1">
                        {meal.foods.slice(0, 3).map((mf) => (
                          <p key={mf.id} className="truncate text-xs text-muted-foreground">
                            {mf.food.name} ({mf.food.serving_size}) x{mf.servings}
                          </p>
                        ))}
                        {meal.foods.length > 3 && (
                          <p className="text-xs text-muted-foreground">+{meal.foods.length - 3} more</p>
                        )}
                        {meal.foods.length === 0 && (
                          <p className="text-xs text-muted-foreground">No foods</p>
                        )}
                      </div>
                      {meal.total_servings > 1 ? (
                        <>
                          <p className="mb-0.5 text-[10px] text-muted-foreground">Per serving</p>
                          <div className="flex gap-3 text-xs">
                            <span className="text-calories">{Math.round(totals.calories / meal.total_servings)} cal</span>
                            <span className="text-protein">{Math.round(totals.protein / meal.total_servings * 10) / 10}g P</span>
                            <span className="text-carbs">{Math.round(totals.carbs / meal.total_servings * 10) / 10}g C</span>
                            <span className="text-fat">{Math.round(totals.fat / meal.total_servings * 10) / 10}g F</span>
                          </div>
                        </>
                      ) : (
                        <div className="flex gap-3 text-xs">
                          <span className="text-calories">{totals.calories} cal</span>
                          <span className="text-protein">{totals.protein}g P</span>
                          <span className="text-carbs">{totals.carbs}g C</span>
                          <span className="text-fat">{totals.fat}g F</span>
                        </div>
                      )}
                    </CardContent>
                  </Card>
                )
              })}
            </div>
          )}
        </section>
      )}

      {view === 'meal-editor' && (
        <MealEditor
          meal={editingMeal}
          newMealId={newMealId}
          name={mealName}
          setName={setMealName}
          totalServings={mealTotalServings}
          setTotalServings={setMealTotalServings}
          foods={mealFoods}
          setFoods={setMealFoods}
          onSaved={handleMealSaved}
          onSavingChange={setSavingMeal}
          addingFood={addingFood || creatingFoods > 0}
          onBack={closeEditor}
          onAddFood={() => setView('food-picker')}
        />
      )}

      {view === 'food-picker' && (
        <FoodPicker
          onSelect={(food) => handleFoodSelected(food, sessionKey)}
          onSavingChange={(saving) => {
            if (sessionKey !== editorSession.current) return
            setCreatingFoods((count) => count + (saving ? 1 : -1))
          }}
        />
      )}
    </div>
  )
}
