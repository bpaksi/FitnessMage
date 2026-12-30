'use client'

import { useState, useMemo } from 'react'
import { Card, CardContent, CardHeader, CardTitle } from '@/components/ui/card'
import { Button } from '@/components/ui/button'
import { Input } from '@/components/ui/input'
import { Label } from '@/components/ui/label'
import {
  Select,
  SelectContent,
  SelectItem,
  SelectTrigger,
  SelectValue,
} from '@/components/ui/select'
import { DIET_PRESETS } from '@/lib/constants/diet-presets'
import { calculatePersonalizedGoals } from '@/lib/utils/goal-calculator'
import type { BiologicalSex } from '@/lib/types/calculator'
import type { MacroGoals, Units } from '@/lib/types/settings'

interface MacroCalculatorSectionProps {
  units: Units
  onApply: (goals: MacroGoals) => void
}

export function MacroCalculatorSection({ units, onApply }: MacroCalculatorSectionProps) {
  const [sex, setSex] = useState<BiologicalSex>('male')
  const [weight, setWeight] = useState<number>(units === 'imperial' ? 170 : 77)
  const [activePreset, setActivePreset] = useState<string>('balanced')

  const preset = DIET_PRESETS.find((p) => p.id === activePreset)!
  const activePhilosophy = preset.philosophy

  const results = useMemo(
    () => calculatePersonalizedGoals(weight, units, sex, preset.ratio),
    [weight, units, sex, preset.ratio]
  )

  return (
    <Card className="border-border bg-card">
      <CardHeader>
        <CardTitle className="text-base text-foreground">Macro Calculator</CardTitle>
        <p className="text-xs text-muted-foreground">
          Personalize your macro targets based on your body and diet preference
        </p>
      </CardHeader>
      <CardContent className="space-y-5">
        {/* Sex & Weight */}
        <div className="grid grid-cols-2 gap-4">
          <div className="space-y-2">
            <Label className="text-muted-foreground">Sex</Label>
            <Select value={sex} onValueChange={(v) => setSex(v as BiologicalSex)}>
              <SelectTrigger aria-label="Sex" className="w-full bg-background text-foreground">
                <SelectValue />
              </SelectTrigger>
              <SelectContent>
                <SelectItem value="male">Male</SelectItem>
                <SelectItem value="female">Female</SelectItem>
              </SelectContent>
            </Select>
          </div>
          <div className="space-y-2">
            <Label className="text-muted-foreground">
              Weight ({units === 'imperial' ? 'lbs' : 'kg'})
            </Label>
            <Input
              type="number"
              min={1}
              value={weight}
              aria-label={`Weight (${units === 'imperial' ? 'lbs' : 'kg'})`}
              onChange={(e) => setWeight(Math.max(1, +e.target.value))}
              className="bg-background text-foreground"
            />
          </div>
        </div>

        {/* Diet Philosophy Pills */}
        <div className="space-y-2">
          <Label className="text-muted-foreground">Diet Philosophy</Label>
          <div className="flex flex-wrap gap-2">
            {DIET_PRESETS.map((p) => (
              <button
                key={p.id}
                type="button"
                onClick={() => setActivePreset(p.id)}
                aria-pressed={activePreset === p.id}
                className={`min-h-11 rounded-full border px-3 py-1.5 text-xs font-medium transition-colors ${
                  activePreset === p.id
                    ? 'border-primary bg-primary/10 text-primary underline underline-offset-4'
                    : 'border-input text-muted-foreground hover:border-primary/50'
                }`}
              >
                {p.name}
              </button>
            ))}
          </div>
          <p className="animate-in fade-in duration-300 text-xs text-muted-foreground">
            {activePhilosophy}
          </p>
        </div>

        {/* Results Preview */}
        <div className="space-y-2">
          <Label className="text-muted-foreground">Calculated Targets</Label>
          <div className="grid grid-cols-4 gap-3">
            <div className="rounded-lg border border-border bg-background p-3 text-center">
              <p className="text-lg font-semibold text-calories">{results.calories}</p>
              <p className="text-[10px] text-muted-foreground">Calories</p>
            </div>
            <div className="rounded-lg border border-border bg-background p-3 text-center">
              <p className="text-lg font-semibold text-protein">{results.protein}g</p>
              <p className="text-[10px] text-muted-foreground">Protein</p>
            </div>
            <div className="rounded-lg border border-border bg-background p-3 text-center">
              <p className="text-lg font-semibold text-carbs">{results.carbs}g</p>
              <p className="text-[10px] text-muted-foreground">Carbs</p>
            </div>
            <div className="rounded-lg border border-border bg-background p-3 text-center">
              <p className="text-lg font-semibold text-fat">{results.fat}g</p>
              <p className="text-[10px] text-muted-foreground">Fat</p>
            </div>
          </div>
        </div>

        <Button
          onClick={() => onApply(results)}
          className="bg-primary text-primary-foreground hover:bg-primary/90"
        >
          Apply to Daily Goals
        </Button>
      </CardContent>
    </Card>
  )
}
