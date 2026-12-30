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
import { CALORIES_PER_LB, calculatePersonalizedGoals, toLbs } from '@/lib/utils/goal-calculator'
import type { BiologicalSex } from '@/lib/types/calculator'
import type { MacroGoals, Units } from '@/lib/types/settings'

interface MacroCalculatorSectionProps {
  units: Units
  onApply: (goals: MacroGoals) => void
  /** Resolves false if the unit could not be saved. */
  onUnitsChange: (units: Units) => Promise<boolean>
}

export function MacroCalculatorSection({ units, onApply, onUnitsChange }: MacroCalculatorSectionProps) {
  const [sex, setSex] = useState<BiologicalSex>('male')
  const [weight, setWeight] = useState<number>(units === 'imperial' ? 170 : 77)
  const [activePreset, setActivePreset] = useState<string>('balanced')
  // Locks the weight and unit while a save is in flight, so it converts once
  const [savingUnits, setSavingUnits] = useState(false)

  const preset = DIET_PRESETS.find((p) => p.id === activePreset)!
  const activePhilosophy = preset.philosophy

  const results = useMemo(
    () => calculatePersonalizedGoals(weight, units, sex, preset.ratio, preset.proteinPerLb),
    [weight, units, sex, preset]
  )

  const lbs = toLbs(weight, units)
  const cal = results.calories.toLocaleString('en-US')
  const percent = (share: number) => `${Math.round(share * 100)}%`
  const formulas = [
    ['Calories', `${lbs} lbs × ${CALORIES_PER_LB[sex]} = ${cal}`],
    [
      'Protein',
      preset.proteinPerLb === undefined
        ? `${cal} × ${percent(preset.ratio.protein)} ÷ 4 = ${results.protein}g`
        : `${lbs} lbs × ${preset.proteinPerLb}g = ${results.protein}g`,
    ],
    ['Carbs', `${cal} × ${percent(preset.ratio.carbs)} ÷ 4 = ${results.carbs}g`],
    ['Fat', `(${cal} − ${results.protein} × 4 − ${results.carbs} × 4) ÷ 9 = ${results.fat}g`],
  ]

  async function changeUnits(next: Units) {
    if (next === units || savingUnits) return
    setSavingUnits(true)
    if (await onUnitsChange(next)) {
      setWeight((w) => Math.max(1, Math.round(next === 'imperial' ? w * 2.20462 : w / 2.20462)))
    }
    setSavingUnits(false)
  }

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
            <div className="flex gap-2">
              <Input
                type="number"
                min={1}
                value={weight}
                disabled={savingUnits}
                aria-label={`Weight (${units === 'imperial' ? 'lbs' : 'kg'})`}
                onChange={(e) => setWeight(Math.max(1, +e.target.value))}
                className="bg-background text-foreground"
              />
              <div role="group" aria-label="Weight unit" className="flex gap-1">
                {([['imperial', 'lbs'], ['metric', 'kg']] as const).map(([value, label]) => (
                  <Button
                    key={value}
                    type="button"
                    variant="outline"
                    aria-pressed={units === value}
                    disabled={savingUnits}
                    onClick={() => changeUnits(value)}
                    className="min-h-11 text-xs text-muted-foreground aria-pressed:border-primary aria-pressed:text-primary aria-pressed:underline"
                  >
                    {label}
                  </Button>
                ))}
              </div>
            </div>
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

        <section aria-label="Formulas" className="space-y-2 rounded-lg border border-border bg-background p-3">
          <h3 className="text-xs font-medium text-muted-foreground">How {preset.name} is calculated</h3>
          <dl className="space-y-1 text-xs">
            {formulas.map(([label, formula]) => (
              <div key={label} className="flex gap-3">
                <dt className="w-16 shrink-0 text-muted-foreground">{label}</dt>
                <dd className="tabular-nums text-foreground">{formula}</dd>
              </div>
            ))}
          </dl>
          <p className="text-xs text-muted-foreground">
            Calories are an estimate for a moderately active day. Protein and carbs have 4 calories per gram, fat has 9.
            {units === 'metric' && ` ${weight} kg is converted to ${lbs} lbs.`}
          </p>
        </section>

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
