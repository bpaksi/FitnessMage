'use client'

import { formatNumber, percentOfTarget, roundTenth } from '@/lib/utils/nutrition-format'

interface MacroProgressBarProps {
  label: string
  /** Null when the value is unknown; unknown is never shown as zero. */
  current: number | null
  goal: number
  color: string
  unit?: string
}

export function MacroProgressBar({ label, current, goal, color, unit = '' }: MacroProgressBarProps) {
  const percent = current === null ? null : percentOfTarget(current, goal)
  const width = Math.min(percent ?? 0, 100)
  const remaining = current === null ? 0 : Math.max(roundTenth(goal - current), 0)
  // Totals keep tenths, so an overage under 1 must still be said.
  const aboveBy = current === null ? 0 : roundTenth(current - goal)
  const isOver = goal > 0 && aboveBy > 0
  const isNearGoal = width >= 90

  const barColor = isOver ? 'var(--above-target)' : color
  const glowStyle = isNearGoal && !isOver ? { boxShadow: `0 0 12px color-mix(in srgb, ${color} 25%, transparent)` } : {}

  return (
    <div className="space-y-1.5">
      <div className="flex flex-wrap items-baseline justify-between gap-x-2">
        <span className="text-xs font-medium uppercase tracking-wider text-muted-foreground">{label}</span>
        <span className="text-xs tabular-nums text-muted-foreground">
          {current === null ? (
            <>Not available{goal > 0 && <> &middot; target {formatNumber(goal)}{unit}</>}</>
          ) : goal > 0 ? (
            <>
              {formatNumber(current)}{unit} / {formatNumber(goal)}{unit} &middot; {percent}%
              {isOver ? (
                <span className="ml-1 text-above-target">&middot; <span aria-hidden="true">▲ </span>{formatNumber(aboveBy)}{unit} above target</span>
              ) : (
                <span className="ml-1">&middot; {formatNumber(remaining)} left</span>
              )}
            </>
          ) : (
            <>{formatNumber(current)}{unit} &middot; no target</>
          )}
        </span>
      </div>
      {current === null || !(goal > 0) ? (
        // No progressbar role: without a value it would be read as loading.
        <div aria-hidden="true" className="h-2.5 rounded-full border border-dashed border-input" />
      ) : (
        <div
          className="relative h-2.5 overflow-hidden rounded-full bg-secondary"
          role="progressbar"
          aria-valuenow={Math.max(0, Math.min(Math.round(current), goal))}
          aria-valuemin={0}
          aria-valuemax={goal}
          aria-valuetext={`${formatNumber(current)} of ${formatNumber(goal)}${unit}, ${percent}%${isOver ? `, ${formatNumber(aboveBy)}${unit} above target` : ''}`}
          aria-label={label}
        >
          <div
            className="absolute inset-y-0 left-0 rounded-full transition-all duration-500 ease-out motion-reduce:transition-none"
            style={{
              width: `${width}%`,
              backgroundColor: barColor,
              ...glowStyle,
            }}
          />
        </div>
      )}
    </div>
  )
}
