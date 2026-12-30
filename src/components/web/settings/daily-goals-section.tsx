'use client'

import { Card, CardContent, CardHeader, CardTitle } from '@/components/ui/card'
import { Button } from '@/components/ui/button'
import { Input } from '@/components/ui/input'
import { Label } from '@/components/ui/label'
import type { MacroGoals } from '@/lib/types/settings'

interface DailyGoalsSectionProps {
  goals: MacroGoals
  savedGoals: MacroGoals
  onGoalsChange: (goals: MacroGoals) => void
  onSave: () => void
}

export function DailyGoalsSection({ goals, savedGoals, onGoalsChange, onSave }: DailyGoalsSectionProps) {
  function handleInputChange(field: keyof MacroGoals, value: number) {
    onGoalsChange({ ...goals, [field]: value })
  }

  const hasChanges =
    goals.calories !== savedGoals.calories ||
    goals.protein !== savedGoals.protein ||
    goals.carbs !== savedGoals.carbs ||
    goals.fat !== savedGoals.fat ||
    goals.water !== savedGoals.water

  return (
    <Card className="border-border bg-card">
      <CardHeader>
        <CardTitle className="text-base text-foreground">Daily Goals</CardTitle>
      </CardHeader>
      <CardContent className="space-y-5">
        {/* Macro Inputs */}
        <div className="grid grid-cols-2 gap-4">
          <div className="space-y-2">
            <Label htmlFor="goal-calories" className="text-muted-foreground">Calories</Label>
            <Input
              id="goal-calories"
              type="number"
              value={goals.calories}
              onChange={(e) => handleInputChange('calories', +e.target.value)}
              className="bg-background text-foreground"
            />
          </div>
          <div className="space-y-2">
            <Label htmlFor="goal-protein" className="text-muted-foreground">Protein (g)</Label>
            <Input
              id="goal-protein"
              type="number"
              value={goals.protein}
              onChange={(e) => handleInputChange('protein', +e.target.value)}
              className="bg-background text-foreground"
            />
          </div>
          <div className="space-y-2">
            <Label htmlFor="goal-carbs" className="text-muted-foreground">Carbs (g)</Label>
            <Input
              id="goal-carbs"
              type="number"
              value={goals.carbs}
              onChange={(e) => handleInputChange('carbs', +e.target.value)}
              className="bg-background text-foreground"
            />
          </div>
          <div className="space-y-2">
            <Label htmlFor="goal-fat" className="text-muted-foreground">Fat (g)</Label>
            <Input
              id="goal-fat"
              type="number"
              value={goals.fat}
              onChange={(e) => handleInputChange('fat', +e.target.value)}
              className="bg-background text-foreground"
            />
          </div>
          <div className="space-y-2">
            <Label htmlFor="goal-water" className="text-muted-foreground">Water (cups)</Label>
            <Input
              id="goal-water"
              type="number"
              value={goals.water}
              onChange={(e) => handleInputChange('water', +e.target.value)}
              className="bg-background text-foreground"
            />
            <div className="flex gap-2">
              {[
                { label: 'Half gallon', cups: 8 },
                { label: 'Gallon', cups: 16 },
              ].map((preset) => (
                <Button
                  key={preset.cups}
                  type="button"
                  variant="outline"
                  aria-pressed={goals.water === preset.cups}
                  onClick={() => handleInputChange('water', preset.cups)}
                  className="min-h-11 text-xs text-muted-foreground aria-pressed:border-primary aria-pressed:text-primary aria-pressed:underline"
                >
                  {preset.label}
                </Button>
              ))}
            </div>
          </div>
        </div>

        <div className="flex gap-3">
          <Button
            onClick={onSave}
            className="bg-primary text-primary-foreground hover:bg-primary/90"
          >
            Save Goals
          </Button>
          <Button
            variant="outline"
            disabled={!hasChanges}
            onClick={() => onGoalsChange(savedGoals)}
            className="text-muted-foreground hover:bg-secondary hover:text-foreground disabled:opacity-40"
          >
            Cancel
          </Button>
        </div>
      </CardContent>
    </Card>
  )
}
