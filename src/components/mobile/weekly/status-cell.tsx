'use client'

import { Circle, Check, X } from 'lucide-react'

interface StatusCellProps {
  value: number | null
  goal: number
  isToday: boolean
  isFuture: boolean
  color: string
}

export function StatusCell({ value, goal, isToday, isFuture, color }: StatusCellProps) {
  if (isFuture || value === null) {
    return (
      <span className="flex items-center justify-center text-muted-foreground" role="img" aria-label="Not logged">
        <Circle size={10} />
      </span>
    )
  }

  if (isToday && value > 0) {
    return (
      <span className="flex items-center justify-center" style={{ color }} role="img" aria-label="In progress">
        <Circle size={10} className="fill-current" />
      </span>
    )
  }

  // Above target is information, not success or failure.
  if (goal > 0 && value > goal) {
    return (
      <span className="flex items-center justify-center text-above-target" role="img" aria-label="Above target">
        <span aria-hidden="true">▲</span>
      </span>
    )
  }

  const percentage = goal > 0 ? value / goal : 0
  const met = percentage >= 0.9

  return (
    <span className={`flex items-center justify-center ${met ? 'text-success' : 'text-destructive'}`}
      role="img"
      aria-label={met ? 'Target met' : 'Target not met'}
    >
      {met ? <Check size={14} strokeWidth={2.5} /> : <X size={14} strokeWidth={2.5} />}
    </span>
  )
}
