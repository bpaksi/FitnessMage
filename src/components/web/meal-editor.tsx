'use client'

import { Plus, Trash2 } from 'lucide-react'
import { toast } from 'sonner'
import { useState } from 'react'
import { Button } from '@/components/ui/button'
import { Input } from '@/components/ui/input'
import { Label } from '@/components/ui/label'
import type { Food } from '@/lib/types/food'
import type { Meal } from '@/lib/types/meal'

export interface SelectedFood {
  food: Food
  servings: number
}

interface MealEditorProps {
  meal?: Meal | null
  name: string
  setName: (name: string) => void
  totalServings: number
  setTotalServings: (n: number) => void
  foods: SelectedFood[]
  setFoods: (foods: SelectedFood[]) => void
  onSaved: () => void
  onBack: () => void
  onAddFood: () => void
}

export function MealEditor({
  meal,
  name,
  setName,
  totalServings,
  setTotalServings,
  foods,
  setFoods,
  onSaved,
  onBack,
  onAddFood,
}: MealEditorProps) {
  const [saving, setSaving] = useState(false)
  const isEdit = !!meal

  function handleRemoveFood(index: number) {
    setFoods(foods.filter((_, i) => i !== index))
  }

  function handleServingsChange(index: number, servings: number) {
    setFoods(foods.map((f, i) => (i === index ? { ...f, servings } : f)))
  }

  const totals = foods.reduce(
    (acc, { food, servings }) => ({
      calories: acc.calories + Math.round(food.calories * servings),
      protein: acc.protein + Math.round(food.protein * servings * 10) / 10,
      carbs: acc.carbs + Math.round(food.carbs * servings * 10) / 10,
      fat: acc.fat + Math.round(food.fat * servings * 10) / 10,
    }),
    { calories: 0, protein: 0, carbs: 0, fat: 0 },
  )

  const perServing = {
    calories: Math.round(totals.calories / totalServings),
    protein: Math.round((totals.protein / totalServings) * 10) / 10,
    carbs: Math.round((totals.carbs / totalServings) * 10) / 10,
    fat: Math.round((totals.fat / totalServings) * 10) / 10,
  }

  async function handleSave() {
    if (!name.trim()) {
      toast.error('Meal name is required')
      return
    }

    setSaving(true)
    try {
      if (isEdit) {
        await fetch(`/api/meals/${meal.id}`, {
          method: 'PATCH',
          headers: { 'Content-Type': 'application/json' },
          body: JSON.stringify({ name: name.trim(), total_servings: totalServings }),
        })

        const existingIds = new Set(meal.foods.map((mf) => mf.food.id))
        const currentFoodIds = new Set(foods.map((f) => f.food.id))

        for (const mf of meal.foods) {
          if (!currentFoodIds.has(mf.food.id)) {
            await fetch(`/api/meals/${meal.id}/foods/${mf.id}`, { method: 'DELETE' })
          }
        }

        for (const f of foods) {
          if (!existingIds.has(f.food.id)) {
            await fetch(`/api/meals/${meal.id}/foods`, {
              method: 'POST',
              headers: { 'Content-Type': 'application/json' },
              body: JSON.stringify({ food_id: f.food.id, servings: f.servings }),
            })
          }
        }

        for (const f of foods) {
          const existing = meal.foods.find((mf) => mf.food.id === f.food.id)
          if (existing && existing.servings !== f.servings) {
            await fetch(`/api/meals/${meal.id}/foods/${existing.id}`, {
              method: 'PATCH',
              headers: { 'Content-Type': 'application/json' },
              body: JSON.stringify({ servings: f.servings }),
            })
          }
        }

        toast.success('Meal updated')
      } else {
        const res = await fetch('/api/meals', {
          method: 'POST',
          headers: { 'Content-Type': 'application/json' },
          body: JSON.stringify({
            name: name.trim(),
            total_servings: totalServings,
            foods: foods.map((f) => ({ food_id: f.food.id, servings: f.servings })),
          }),
        })

        if (!res.ok) {
          const err = await res.json()
          toast.error(err.error || 'Failed to create meal')
          return
        }
        toast.success('Meal created')
      }

      onSaved()
    } finally {
      setSaving(false)
    }
  }

  return (
    <div className="space-y-6">
      <div className="space-y-2">
        <Label htmlFor="meal-name" className="text-muted-foreground">Meal Name</Label>
        <Input
          id="meal-name"
          value={name}
          onChange={(e) => setName(e.target.value)}
          className="bg-background text-foreground"
          placeholder="e.g. Chicken & Rice Bowl"
        />
      </div>

      <div className="space-y-2">
        <Label htmlFor="meal-servings" className="text-muted-foreground">Makes __ servings</Label>
        <Input
          id="meal-servings"
          type="number"
          min={1}
          step={1}
          value={totalServings}
          onChange={(e) => setTotalServings(Math.max(1, +e.target.value || 1))}
          className="w-24 bg-background text-foreground"
        />
      </div>

      <div className="space-y-2">
        <div className="flex items-center justify-between">
          <Label className="text-muted-foreground">Foods</Label>
          <Button
            variant="outline"
            size="sm"
            onClick={onAddFood}
            className="text-muted-foreground hover:bg-secondary"
          >
            <Plus className="mr-1 h-3 w-3" />
            Add Food
          </Button>
        </div>

        {foods.length === 0 ? (
          <p className="py-4 text-center text-sm text-muted-foreground">
            No foods added yet
          </p>
        ) : (
          <div className="space-y-2">
            {foods.map((item, index) => (
              <div
                key={`${item.food.id}-${index}`}
                className="flex items-center gap-3 rounded-md border border-border p-2"
              >
                <div className="flex-1 min-w-0">
                  <p className="truncate text-sm text-foreground">
                    {item.food.name} ({item.food.serving_size})
                  </p>
                  <p className="text-xs text-muted-foreground">
                    {Math.round(item.food.calories * item.servings)} cal
                  </p>
                </div>
                <Input
                  type="number"
                  min={0.1}
                  step={0.5}
                  value={item.servings}
                  aria-label={`Servings of ${item.food.name}`}
                  onChange={(e) => handleServingsChange(index, +e.target.value || 1)}
                  className="w-20 bg-background text-center text-foreground"
                />
                <Button
                  variant="ghost"
                  size="sm"
                  onClick={() => handleRemoveFood(index)}
                  aria-label={`Remove ${item.food.name}`}
                  className="text-destructive hover:bg-destructive/10 hover:text-destructive"
                >
                  <Trash2 className="h-4 w-4" />
                </Button>
              </div>
            ))}
          </div>
        )}
      </div>

      {foods.length > 0 && (
        <div className="rounded-md border border-border p-3">
          <p className="mb-1 text-xs font-medium text-muted-foreground">Meal Totals</p>
          <div className="flex gap-4 text-sm">
            <span className="text-calories">{totals.calories} cal</span>
            <span className="text-protein">{totals.protein}g P</span>
            <span className="text-carbs">{totals.carbs}g C</span>
            <span className="text-fat">{totals.fat}g F</span>
          </div>
          {totalServings > 1 && (
            <>
              <p className="mb-1 mt-2 text-xs font-medium text-muted-foreground">Per Serving</p>
              <div className="flex gap-4 text-sm">
                <span className="text-calories">{perServing.calories} cal</span>
                <span className="text-protein">{perServing.protein}g P</span>
                <span className="text-carbs">{perServing.carbs}g C</span>
                <span className="text-fat">{perServing.fat}g F</span>
              </div>
            </>
          )}
        </div>
      )}

      <div className="flex gap-3">
        <Button
          variant="outline"
          onClick={onBack}
          className="text-muted-foreground"
        >
          Cancel
        </Button>
        <Button
          onClick={handleSave}
          disabled={saving}
          className="bg-primary text-primary-foreground hover:bg-primary/90"
        >
          {saving ? 'Saving...' : isEdit ? 'Update' : 'Create'}
        </Button>
      </div>
    </div>
  )
}
