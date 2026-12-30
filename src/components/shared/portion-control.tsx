'use client'

import { AmountInput, getAmountLabel } from '@/components/mobile/amount-input'
import { MACROS, type MacroKey, type MacroValues } from '@/components/shared/macro-summary'
import { foodLabel, formatNumber, percentOfTarget, roundTenth } from '@/lib/utils/nutrition-format'

interface PortionControlProps {
  name: string
  servingSize: string | null
  perServing: MacroValues
  servings: number
  onServingsChange: (servings: number) => void
  /** The day without this entry. With targets, previews the day total. */
  otherTotals?: MacroValues
  targets?: Record<MacroKey, number>
}

/** Choose a portion and see its effect before saving. */
export function PortionControl({
  name,
  servingSize,
  perServing,
  servings,
  onServingsChange,
  otherTotals,
  targets,
}: PortionControlProps) {
  return (
    <div className="space-y-3">
      <p className="break-words text-sm font-medium">{foodLabel(name, servingSize)}</p>
      <AmountInput servingSize={servingSize} servings={servings} onServingsChange={onServingsChange} />

      <div role="group" aria-label="Serving preview" aria-live="polite" className="space-y-1">
        <p className="text-xs text-muted-foreground">
          This portion: {getAmountLabel(servingSize, servings)}
          {otherTotals && targets && ' · day total after saving'}
        </p>
        <dl className="space-y-1 text-sm tabular-nums">
          {MACROS.map(({ key, label, unit }) => {
            const per = perServing[key]
            const portion = per === null ? null : roundTenth(per * servings)
            const other = otherTotals?.[key]
            const target = targets?.[key] ?? 0
            const after = other == null ? null : roundTenth(other + (portion ?? 0))
            const percent = after === null ? null : percentOfTarget(after, target)
            const above = after === null || !(target > 0) ? 0 : roundTenth(after - target)

            return (
              <div key={key} className="flex flex-wrap items-baseline justify-between gap-x-3">
                <dt className="text-muted-foreground">{label}</dt>
                <dd>
                  {portion === null ? 'Not available' : `${formatNumber(portion)}${unit}`}
                  {after !== null && target > 0 && (
                    <span className="text-muted-foreground">
                      {' '}
                      → {portion === null && 'at least '}
                      {formatNumber(after)}
                      {unit} of {formatNumber(target)}
                      {unit} · {percent}%
                      {above > 0 && (
                        <span className="text-above-target">
                          {' '}
                          · <span aria-hidden="true">▲ </span>
                          {formatNumber(above)}
                          {unit} above target
                        </span>
                      )}
                    </span>
                  )}
                </dd>
              </div>
            )
          })}
        </dl>
      </div>
    </div>
  )
}
