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
  /** 0 means the amount is incomplete; the caller must not submit it. */
  onServingsChange: (servings: number) => void
  /** Identifies the food so the weight of one piece is remembered; enables counting. */
  foodKey?: string
}

export function AmountInput({ servingSize, servings, onServingsChange, foodKey }: AmountInputProps) {
  const parsed = parseServingSize(servingSize)

  if (!parsed.parseable) {
    return (
      <ServingsStepper
        servings={servings}
        onServingsChange={onServingsChange}
      />
    )
  }

  const stepper = {
    baseQuantity: parsed.quantity,
    unit: parsed.unit,
    servings,
    onServingsChange,
  }

  if (foodKey && COUNTABLE_UNITS.includes(parsed.unit)) {
    return <WeightOrCount key={foodKey} foodKey={foodKey} {...stepper} />
  }

  return <AmountStepper {...stepper} />
}

// --- Count mode: "3 eggs" for a food whose nutrition is per weight ---

const COUNTABLE_UNITS = ['g', 'oz']

function pieceStorageKey(foodKey: string, unit: string) {
  return `piece-weight:${unit}:${foodKey.toLowerCase()}`
}

function readPieceWeight(key: string): string {
  try {
    return localStorage.getItem(key) ?? ''
  } catch {
    return ''
  }
}

function writePieceWeight(key: string, value: string) {
  try {
    localStorage.setItem(key, value)
  } catch {
    // Storage blocked or full: the weight is asked for again next time
  }
}

function toPositive(value: string): number {
  const num = Number(value)
  return Number.isFinite(num) && num > 0 ? num : 0
}

function WeightOrCount({ foodKey, ...stepper }: AmountStepperProps & { foodKey: string }) {
  const { baseQuantity, unit, servings, onServingsChange } = stepper
  const storageKey = pieceStorageKey(foodKey, unit)
  const [counting, setCounting] = useState(false)
  const [count, setCount] = useState('1')
  const [each, setEach] = useState('')
  // The amount to go back to if counting is left without entering anything
  const [untouched, setUntouched] = useState<number | null>(null)

  function update(nextCount: string, nextEach: string) {
    setCount(nextCount)
    setEach(nextEach)
    const total = toPositive(nextCount) * toPositive(nextEach)
    onServingsChange(Math.round(amountToServings(total, baseQuantity) * 1000) / 1000)
  }

  function edit(nextCount: string, nextEach: string) {
    setUntouched(null)
    update(nextCount, nextEach)
  }

  // On blur, not per keystroke: deleting "50" must not leave "5" remembered
  function rememberEach() {
    if (toPositive(each)) writePieceWeight(storageKey, each)
  }

  function startCounting() {
    if (counting) return
    setCounting(true)
    setUntouched(servings)
    update('1', readPieceWeight(storageKey))
  }

  function stopCounting() {
    if (!counting) return
    setCounting(false)
    if (untouched !== null) onServingsChange(untouched)
    else if (servings <= 0) onServingsChange(1)
  }

  const total = toPositive(count) * toPositive(each)

  return (
    <div>
      <div role="group" aria-label="Enter amount as" className="flex justify-center gap-2 pt-2">
        <ModeButton active={!counting} onClick={stopCounting}>
          Weight ({unit})
        </ModeButton>
        <ModeButton active={counting} onClick={startCounting}>
          Count
        </ModeButton>
      </div>

      {counting ? (
        <div className="py-3">
          <div className="flex items-center justify-center gap-3">
            <button
              type="button"
              onClick={() => edit(formatNum(Math.max(1, toPositive(count) - 1)), each)}
              className="flex size-11 shrink-0 items-center justify-center rounded-full border border-input text-lg text-muted-foreground"
              aria-label="Decrease count"
            >
              &minus;
            </button>
            <input
              type="text"
              inputMode="decimal"
              value={count}
              onChange={(e) => edit(e.target.value, each)}
              className="min-h-11 w-16 bg-transparent text-center text-2xl font-light tabular-nums text-foreground focus:border-b focus:border-primary"
              aria-label="Count"
            />
            <button
              type="button"
              onClick={() => edit(formatNum(Math.floor(toPositive(count)) + 1), each)}
              className="flex size-11 shrink-0 items-center justify-center rounded-full border border-input text-lg text-muted-foreground"
              aria-label="Increase count"
            >
              +
            </button>
          </div>
          <label className="mt-2 flex items-center justify-center gap-2 text-sm text-muted-foreground">
            Each one weighs
            <input
              type="text"
              inputMode="decimal"
              value={each}
              onChange={(e) => edit(count, e.target.value)}
              onBlur={rememberEach}
              className="min-h-11 w-16 rounded-md border border-input bg-background text-center tabular-nums text-foreground"
            />
            {unit}
          </label>
          <p className="mt-2 text-center text-xs text-muted-foreground" aria-live="polite">
            {total > 0 ? `Total ${formatAmount(total, unit)}` : 'Enter a count and the weight of one'}
          </p>
        </div>
      ) : (
        <AmountStepper {...stepper} />
      )}
    </div>
  )
}

function ModeButton({ active, onClick, children }: { active: boolean; onClick: () => void; children: React.ReactNode }) {
  return (
    <button
      type="button"
      onClick={onClick}
      aria-pressed={active}
      className={`min-h-11 rounded-full border px-4 text-xs font-medium ${
        active
          ? 'border-primary bg-primary/10 text-primary underline underline-offset-4'
          : 'border-input text-muted-foreground'
      }`}
    >
      {children}
    </button>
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
          className="min-h-11 w-16 bg-transparent text-center text-2xl font-light tabular-nums text-foreground focus:border-b focus:border-primary"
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
