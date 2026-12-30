'use client'

import { useState, useRef } from 'react'
import {
  parseServingSize,
  amountToServings,
  servingsToAmount,
  formatAmount,
  getDefaultStep,
} from '@/lib/utils/serving-size'

interface AmountInputProps {
  servingSize: string | null | undefined
  servings: number
  onServingsChange: (servings: number) => void
}

export function AmountInput({ servingSize, servings, onServingsChange }: AmountInputProps) {
  const parsed = parseServingSize(servingSize)

  if (!parsed.parseable) {
    return (
      <ServingsStepper
        servings={servings}
        onServingsChange={onServingsChange}
      />
    )
  }

  return (
    <AmountStepper
      baseQuantity={parsed.quantity}
      unit={parsed.unit}
      servings={servings}
      onServingsChange={onServingsChange}
    />
  )
}

/** Formatted button label for the confirm button. */
export function getAmountLabel(servingSize: string | null | undefined, servings: number): string {
  const parsed = parseServingSize(servingSize)
  if (!parsed.parseable) {
    return `${servings} serving${servings !== 1 ? 's' : ''}`
  }
  const amount = servingsToAmount(servings, parsed.quantity)
  return formatAmount(amount, parsed.unit)
}

/** Format display for track screen: returns "6.4 oz" or null if not parseable */
export function getDisplayAmount(servingSize: string | null | undefined, servings: number): string | null {
  const parsed = parseServingSize(servingSize)
  if (!parsed.parseable) return null
  const amount = servingsToAmount(servings, parsed.quantity)
  return formatAmount(amount, parsed.unit)
}

// --- Amount mode: shows input in food's native unit ---

interface AmountStepperProps {
  baseQuantity: number
  unit: string
  servings: number
  onServingsChange: (servings: number) => void
}

function formatNum(n: number): string {
  return Number.isInteger(n) ? n.toString() : parseFloat(n.toFixed(2)).toString()
}

function AmountStepper({ baseQuantity, unit, servings, onServingsChange }: AmountStepperProps) {
  const step = getDefaultStep(baseQuantity)
  const amount = servingsToAmount(servings, baseQuantity)
  const [inputValue, setInputValue] = useState(formatNum(amount))
  const inputRef = useRef<HTMLInputElement>(null)
  const [isFocused, setIsFocused] = useState(false)
  const [prevServings, setPrevServings] = useState(servings)
  const [prevBaseQuantity, setPrevBaseQuantity] = useState(baseQuantity)

  // Sync input when servings change externally (adjust state during render)
  if (prevServings !== servings || prevBaseQuantity !== baseQuantity) {
    setPrevServings(servings)
    setPrevBaseQuantity(baseQuantity)
    if (!isFocused) {
      setInputValue(formatNum(servingsToAmount(servings, baseQuantity)))
    }
  }

  function commitValue(val: string) {
    const num = parseFloat(val)
    if (isNaN(num) || num <= 0) {
      // Reset to current
      setInputValue(formatNum(amount))
      return
    }
    const newServings = amountToServings(num, baseQuantity)
    onServingsChange(Math.round(newServings * 1000) / 1000)
    setInputValue(formatNum(num))
  }

  function adjust(delta: number) {
    const newAmount = Math.max(step, Math.round((amount + delta) * 100) / 100)
    const newServings = amountToServings(newAmount, baseQuantity)
    onServingsChange(Math.round(newServings * 1000) / 1000)
  }

  return (
    <div className="flex items-center justify-center gap-3 py-4">
      <button
        onClick={() => adjust(-step)}
        className="flex size-11 shrink-0 items-center justify-center rounded-full border border-input text-lg text-muted-foreground"
        aria-label={`Decrease by ${step} ${unit}`}
      >
        &minus;
      </button>
      <div className="flex items-baseline gap-1.5">
        <input
          ref={inputRef}
          type="text"
          inputMode="decimal"
          value={inputValue}
          onChange={(e) => setInputValue(e.target.value)}
          onFocus={() => setIsFocused(true)}
          onBlur={(e) => { setIsFocused(false); commitValue(e.target.value) }}
          onKeyDown={(e) => {
            if (e.key === 'Enter') {
              e.currentTarget.blur()
            }
          }}
          className="min-h-11 w-16 bg-transparent text-center text-2xl font-light tabular-nums text-foreground outline-none focus:border-b focus:border-primary"
          aria-label={`Amount in ${unit}`}
        />
        <span className="text-sm text-muted-foreground">{unit}</span>
      </div>
      <button
        onClick={() => adjust(step)}
        className="flex size-11 shrink-0 items-center justify-center rounded-full border border-input text-lg text-muted-foreground"
        aria-label={`Increase by ${step} ${unit}`}
      >
        +
      </button>
    </div>
  )
}

// --- Fallback servings stepper (existing behavior) ---

interface ServingsStepperProps {
  servings: number
  onServingsChange: (servings: number) => void
}

function ServingsStepper({ servings, onServingsChange }: ServingsStepperProps) {
  function adjust(delta: number) {
    onServingsChange(Math.max(0.25, Math.round((servings + delta) * 4) / 4))
  }

  return (
    <div className="flex items-center justify-center gap-6 py-4">
      <button
        onClick={() => adjust(-0.25)}
        className="flex size-11 shrink-0 items-center justify-center rounded-full border border-input text-lg text-muted-foreground"
        aria-label="Decrease servings"
      >
        &minus;
      </button>
      <span className="min-w-[60px] text-center text-2xl font-light tabular-nums text-foreground">
        {servings}
      </span>
      <button
        onClick={() => adjust(0.25)}
        className="flex size-11 shrink-0 items-center justify-center rounded-full border border-input text-lg text-muted-foreground"
        aria-label="Increase servings"
      >
        +
      </button>
    </div>
  )
}
