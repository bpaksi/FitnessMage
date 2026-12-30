'use client'

import { useState, useEffect } from 'react'
import { Drawer, DrawerContent, DrawerHeader, DrawerTitle } from '@/components/ui/drawer'
import { Button } from '@/components/ui/button'
import { Input } from '@/components/ui/input'
import { Label } from '@/components/ui/label'
import { apiClient } from '@/lib/mobile/api-client'
import type { DailyLogEntry } from '@/lib/types/log'

interface EditFoodSheetProps {
  entry: DailyLogEntry | null
  open: boolean
  onClose: () => void
  onSaved: () => void
}

export function EditFoodSheet({ entry, open, onClose, onSaved }: EditFoodSheetProps) {
  const [name, setName] = useState('')
  const [servingSize, setServingSize] = useState('')
  const [calories, setCalories] = useState(0)
  const [protein, setProtein] = useState(0)
  const [carbs, setCarbs] = useState(0)
  const [fat, setFat] = useState(0)
  const [saving, setSaving] = useState(false)

  useEffect(() => {
    if (entry?.food) {
      setName(entry.food.name)
      setServingSize(entry.food.serving_size || '')
      // Normalize to per-serving values
      const s = entry.servings || 1
      setCalories(Math.round(Number(entry.calories) / s))
      setProtein(Math.round((Number(entry.protein) / s) * 10) / 10)
      setCarbs(Math.round((Number(entry.carbs) / s) * 10) / 10)
      setFat(Math.round((Number(entry.fat) / s) * 10) / 10)
    }
  }, [entry])

  async function handleSave() {
    if (!entry?.food_id) return
    setSaving(true)
    try {
      await apiClient(`/api/foods/${entry.food_id}`, {
        method: 'PUT',
        body: { name, serving_size: servingSize, calories, protein, carbs, fat },
      })
      onSaved()
      onClose()
    } finally {
      setSaving(false)
    }
  }

  const inputClass = 'bg-background text-foreground'

  return (
    <Drawer open={open} onOpenChange={(o) => !o && onClose()}>
      <DrawerContent className="border-border bg-card">
        <DrawerHeader>
          <DrawerTitle className="text-foreground">Edit Food</DrawerTitle>
        </DrawerHeader>
        <div className="space-y-3 px-4 pb-8">
          <div className="space-y-1.5">
            <Label htmlFor="edit-food-name" className="text-muted-foreground">Name</Label>
            <Input id="edit-food-name" value={name} onChange={(e) => setName(e.target.value)} className={inputClass} />
          </div>
          <div className="space-y-1.5">
            <Label htmlFor="edit-food-serving-size" className="text-muted-foreground">Serving Size</Label>
            <Input id="edit-food-serving-size" value={servingSize} onChange={(e) => setServingSize(e.target.value)} className={inputClass} />
          </div>
          <div className="grid grid-cols-2 gap-3">
            <div className="space-y-1.5">
              <Label htmlFor="edit-food-calories" className="text-muted-foreground">Calories</Label>
              <Input id="edit-food-calories" type="number" value={calories} onChange={(e) => setCalories(+e.target.value)} className={inputClass} />
            </div>
            <div className="space-y-1.5">
              <Label htmlFor="edit-food-protein-g" className="text-muted-foreground">Protein (g)</Label>
              <Input id="edit-food-protein-g" type="number" step="0.1" value={protein} onChange={(e) => setProtein(+e.target.value)} className={inputClass} />
            </div>
            <div className="space-y-1.5">
              <Label htmlFor="edit-food-carbs-g" className="text-muted-foreground">Carbs (g)</Label>
              <Input id="edit-food-carbs-g" type="number" step="0.1" value={carbs} onChange={(e) => setCarbs(+e.target.value)} className={inputClass} />
            </div>
            <div className="space-y-1.5">
              <Label htmlFor="edit-food-fat-g" className="text-muted-foreground">Fat (g)</Label>
              <Input id="edit-food-fat-g" type="number" step="0.1" value={fat} onChange={(e) => setFat(+e.target.value)} className={inputClass} />
            </div>
          </div>
          <Button
            onClick={handleSave}
            disabled={saving}
            className="w-full bg-primary text-primary-foreground hover:bg-primary/90"
          >
            {saving ? 'Saving...' : 'Save Food'}
          </Button>
        </div>
      </DrawerContent>
    </Drawer>
  )
}
