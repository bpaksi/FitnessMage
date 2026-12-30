import { MacroProgressBar } from '@/components/mobile/macro-progress-bar'

export const MACROS = [
  { key: 'calories', label: 'Calories', unit: ' kcal', color: 'var(--calories)' },
  { key: 'protein', label: 'Protein', unit: 'g', color: 'var(--protein)' },
  { key: 'carbs', label: 'Carbs', unit: 'g', color: 'var(--carbs)' },
  { key: 'fat', label: 'Fat', unit: 'g', color: 'var(--fat)' },
] as const

export type MacroKey = (typeof MACROS)[number]['key']
/** Null means unknown, which is different from zero. */
export type MacroValues = Record<MacroKey, number | null>

interface MacroSummaryProps {
  totals: MacroValues
  targets: Record<MacroKey, number>
  /** Totals that leave out entries with no value for that nutrient. */
  incomplete?: MacroKey[]
  isLoading?: boolean
}

export function MacroSummary({ totals, targets, incomplete = [], isLoading = false }: MacroSummaryProps) {
  if (isLoading) {
    return (
      <div role="status" className="space-y-5">
        <span className="sr-only">Loading totals</span>
        {MACROS.map(({ key }) => (
          <div key={key} aria-hidden="true" className="space-y-2">
            <div className="h-3 w-20 animate-pulse rounded bg-secondary" />
            <div className="h-2.5 w-full animate-pulse rounded-full bg-secondary" />
          </div>
        ))}
      </div>
    )
  }

  const partial = MACROS.filter(({ key }) => incomplete.includes(key)).map(({ label }) => label)

  return (
    <section aria-label="Daily totals" className="space-y-5">
      {MACROS.map(({ key, label, unit, color }) => (
        <MacroProgressBar
          key={key}
          label={label}
          current={totals[key]}
          goal={targets[key]}
          color={color}
          unit={unit}
        />
      ))}
      {partial.length > 0 && (
        <p className="text-xs text-muted-foreground">
          Partial: some entries have no value for {partial.join(', ')}, so the true total may be higher.
        </p>
      )}
    </section>
  )
}
