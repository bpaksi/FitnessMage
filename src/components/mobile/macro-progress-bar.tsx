'use client'

interface MacroProgressBarProps {
  label: string
  current: number
  goal: number
  color: string
  unit?: string
}

export function MacroProgressBar({ label, current, goal, color, unit = '' }: MacroProgressBarProps) {
  const percentage = goal > 0 ? Math.min((current / goal) * 100, 100) : 0
  const remaining = Math.max(goal - current, 0)
  // Totals keep tenths, so an overage under 1 must still be said.
  const aboveBy = Math.round((current - goal) * 10) / 10
  const isOver = aboveBy > 0
  const isNearGoal = percentage >= 90

  const barColor = isOver ? 'var(--above-target)' : color
  const glowStyle = isNearGoal && !isOver ? { boxShadow: `0 0 12px color-mix(in srgb, ${color} 25%, transparent)` } : {}

  return (
    <div className="space-y-1.5">
      <div className="flex flex-wrap items-baseline justify-between gap-x-2">
        <span className="text-xs font-medium uppercase tracking-wider text-muted-foreground">{label}</span>
        <span className="text-xs tabular-nums text-muted-foreground">
          {Math.round(current)}{unit} / {Math.round(goal)}{unit}
          {isOver ? (
            <span className="ml-1 text-above-target">&middot; <span aria-hidden="true">▲ </span>{aboveBy}{unit} above target</span>
          ) : (
            <span className="ml-1">&middot; {Math.round(remaining)} left</span>
          )}
        </span>
      </div>
      <div
        className="relative h-2.5 overflow-hidden rounded-full bg-secondary"
        role="progressbar"
        aria-valuenow={Math.max(0, Math.min(Math.round(current), goal))}
        aria-valuemin={0}
        aria-valuemax={goal}
        aria-valuetext={`${Math.round(current)} of ${goal}${unit}${isOver ? `, ${aboveBy}${unit} above target` : ''}`}
        aria-label={label}
      >
        <div
          className="absolute inset-y-0 left-0 rounded-full transition-all duration-500 ease-out motion-reduce:transition-none"
          style={{
            width: `${percentage}%`,
            backgroundColor: barColor,
            ...glowStyle,
          }}
        />
      </div>
    </div>
  )
}
