'use client'

import { useRouter } from 'next/navigation'
import { useMobileContext } from '@/contexts/mobile-context'
import { formatCalendarDateLabel, getDayOfMonth } from '@/lib/utils/calendar-date'
import { StatusCell } from './status-cell'

interface DayData {
  date: string
  totals: { calories: number; protein: number; carbs: number; fat: number; water: number } | null
}

interface WeekGridProps {
  days: DayData[]
  goals: { calories: number; protein: number; carbs: number; fat: number; water: number }
}

const MACRO_ROWS = [
  { key: 'calories' as const, label: 'Cal', color: 'var(--calories)' },
  { key: 'protein' as const, label: 'Pro', color: 'var(--protein)' },
  { key: 'carbs' as const, label: 'Carb', color: 'var(--carbs)' },
  { key: 'fat' as const, label: 'Fat', color: 'var(--fat)' },
  { key: 'water' as const, label: 'Water', color: 'var(--water)' },
]

function getDayLabel(dateStr: string): string {
  return formatCalendarDateLabel(dateStr, { weekday: 'short' }).slice(0, 2)
}

export function WeekGrid({ days, goals }: WeekGridProps) {
  const router = useRouter()
  const { today, setSelectedDate } = useMobileContext()

  function handleDayTap(date: string) {
    if (date > today) return
    setSelectedDate(date)
    router.push('/track')
  }

  return (
    <div className="overflow-x-auto">
      <table className="w-full">
        <thead>
          <tr>
            <th className="w-12 py-2 text-left text-[10px] font-normal text-muted-foreground">
              <span className="sr-only">Nutrient</span>
            </th>
            {days.map((day) => {
              const isToday = day.date === today
              return (
                <th
                  key={day.date}
                  className="py-2 text-center"
                >
                  <button
                    onClick={() => handleDayTap(day.date)}
                    disabled={day.date > today}
                    // Seven days cannot each be 44px wide on a 320px screen; they are 44px tall.
                    className={`inline-flex min-h-11 w-full flex-col items-center justify-center gap-0.5 rounded-md px-1 py-1 transition-colors ${
                      isToday
                        ? 'bg-primary/20 text-primary'
                        : 'text-muted-foreground hover:bg-card'
                    } disabled:pointer-events-none disabled:opacity-40`}
                  >
                    <span className="text-[10px] font-medium">{getDayLabel(day.date)}</span>
                    <span className="text-[10px]">{getDayOfMonth(day.date)}</span>
                  </button>
                </th>
              )
            })}
          </tr>
        </thead>
        <tbody>
          {MACRO_ROWS.map((macro) => (
            <tr key={macro.key}>
              <td className="py-2 text-[10px] font-medium text-muted-foreground">{macro.label}</td>
              {days.map((day) => (
                <td key={day.date} className="py-2 text-center">
                  <StatusCell
                    value={day.totals ? day.totals[macro.key] : null}
                    goal={goals[macro.key]}
                    isToday={day.date === today}
                    isFuture={day.date > today}
                    color={macro.color}
                  />
                </td>
              ))}
            </tr>
          ))}
        </tbody>
      </table>
      <p className="pt-3 text-xs text-muted-foreground">
        ✓ target met · ✕ not met · <span className="text-above-target">▲ above target</span>
      </p>
    </div>
  )
}
