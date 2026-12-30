'use client'

import { Input } from '@/components/ui/input'
import {
  Select,
  SelectContent,
  SelectItem,
  SelectTrigger,
  SelectValue,
} from '@/components/ui/select'
import { parseServingSize as parseShared } from '@/lib/utils/serving-size'

const UNITS = [
  'serving',
  'oz',
  'cup',
  'tbsp',
  'tsp',
  'g',
  'ml',
  'piece',
  'slice',
  'bowl',
  'scoop',
  'capsule',
  'tablet',
  'softgel',
] as const

const FRACTION_PILLS = ['1/4', '1/3', '1/2', '2/3', '3/4', '1', '1.5', '2'] as const

interface ServingSizeInputProps {
  value: string
  onChange: (value: string) => void
}

function parseForForm(raw: string): { quantity: string; unit: string } {
  const parsed = parseShared(raw)
  if (parsed.parseable) {
    const matchedUnit = UNITS.find((u) => u === parsed.unit) ?? 'serving'
    return { quantity: parsed.quantity.toString(), unit: matchedUnit }
  }
  // Fallback: simple split for partial/in-progress input
  const trimmed = raw.trim()
  const parts = trimmed.split(/\s+/)
  if (parts.length >= 2) {
    const lastWord = parts[parts.length - 1].toLowerCase()
    const matched = UNITS.find((u) => u === lastWord)
    if (matched) {
      return { quantity: parts.slice(0, -1).join(' ') || '1', unit: matched }
    }
  }
  return { quantity: trimmed || '1', unit: 'serving' }
}

export function ServingSizeInput({ value, onChange }: ServingSizeInputProps) {
  const { quantity, unit } = parseForForm(value)

  function update(newQuantity: string, newUnit: string) {
    onChange(`${newQuantity} ${newUnit}`.trim())
  }

  return (
    <div className="space-y-2">
      <div className="flex gap-2">
        <Input
          value={quantity}
          onChange={(e) => update(e.target.value, unit)}
          placeholder="1"
          aria-label="Quantity"
          className="flex-1 bg-background text-foreground"
          inputMode="decimal"
        />
        <Select value={unit} onValueChange={(u) => update(quantity, u)}>
          <SelectTrigger aria-label="Serving unit" className="w-28 bg-background text-foreground">
            <SelectValue />
          </SelectTrigger>
          <SelectContent position="popper" side="bottom" className="border-border bg-card">
            {UNITS.map((u) => (
              <SelectItem key={u} value={u} className="text-foreground">
                {u}
              </SelectItem>
            ))}
          </SelectContent>
        </Select>
      </div>

      <div className="flex flex-wrap gap-1.5">
        {FRACTION_PILLS.map((frac) => (
          <button
            key={frac}
            type="button"
            onClick={() => update(frac, unit)}
            aria-pressed={quantity === frac}
            className={`min-h-11 min-w-11 rounded-full border px-2.5 py-1 text-xs transition-colors ${
              quantity === frac
                ? 'border-primary bg-primary/20 text-primary'
                : 'border-input text-muted-foreground hover:border-primary/50'
            }`}
          >
            {frac}
          </button>
        ))}
      </div>
    </div>
  )
}
