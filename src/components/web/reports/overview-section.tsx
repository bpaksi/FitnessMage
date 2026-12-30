'use client'

import { usePrefersReducedMotion } from '@/hooks/use-prefers-reduced-motion'
import { useEffect, useState, useMemo } from 'react'
import { Flame } from 'lucide-react'
import { Card, CardContent, CardHeader, CardTitle } from '@/components/ui/card'
import {
  LineChart,
  Line,
  XAxis,
  YAxis,
  CartesianGrid,
  Tooltip,
  ResponsiveContainer,
  ReferenceLine,
} from 'recharts'
import {
  getBrowserTimeZone,
  TIMEZONE_HEADER,
  type CalendarDate,
} from '@/lib/utils/calendar-date'
import type { ReportData, ReportRange } from '@/lib/types/report'

const MACRO_LINES = [
  { key: 'calories', label: 'Calories', color: 'var(--calories)', yAxisId: 'left', dash: undefined },
  { key: 'protein', label: 'Protein', color: 'var(--protein)', yAxisId: 'right', dash: '8 4' },
  { key: 'carbs', label: 'Carbs', color: 'var(--carbs)', yAxisId: 'right', dash: '2 4' },
  { key: 'fat', label: 'Fat', color: 'var(--fat)', yAxisId: 'right', dash: '10 4 2 4' },
] as const

interface OverviewSectionProps {
  range: ReportRange
  today: CalendarDate
}

export function OverviewSection({ range, today }: OverviewSectionProps) {
  const [data, setData] = useState<ReportData | null>(null)
  const [loading, setLoading] = useState(true)
  const [visibleLines, setVisibleLines] = useState<Set<string>>(new Set(['calories']))

  useEffect(() => {
    const controller = new AbortController()
    let active = true

    async function fetchReport() {
      setLoading(true)
      try {
        const timeZone = getBrowserTimeZone()
        const params = new URLSearchParams({ range, today })
        const res = await fetch(`/api/log/report?${params.toString()}`, {
          headers: timeZone ? { [TIMEZONE_HEADER]: timeZone } : undefined,
          signal: controller.signal,
        })
        if (active && res.ok) {
          const report: ReportData = await res.json()
          if (active) setData(report)
        }
      } catch (err) {
        if (err instanceof DOMException && err.name === 'AbortError') return
      } finally {
        if (active) setLoading(false)
      }
    }

    fetchReport()
    return () => {
      active = false
      controller.abort()
    }
  }, [range, today])

  const chartData = useMemo(
    () =>
      data?.daily_totals.map((d) => ({
        date: d.date.slice(5),
        calories: d.totals.calories,
        protein: d.totals.protein,
        carbs: d.totals.carbs,
        fat: d.totals.fat,
      })) || [],
    [data],
  )

  const goalAchievement = useMemo(() => {
    if (!data || data.daily_totals.length === 0) {
      return { calories: 0, protein: 0, carbs: 0, fat: 0 }
    }
    const total = data.daily_totals.length
    const met = {
      calories: data.daily_totals.filter((d) => d.totals.calories >= data.goals.calories * 0.9).length,
      protein: data.daily_totals.filter((d) => d.totals.protein >= data.goals.protein * 0.9).length,
      carbs: data.daily_totals.filter((d) => d.totals.carbs >= data.goals.carbs * 0.9).length,
      fat: data.daily_totals.filter((d) => d.totals.fat >= data.goals.fat * 0.9).length,
    }
    return {
      calories: Math.round((met.calories / total) * 100),
      protein: Math.round((met.protein / total) * 100),
      carbs: Math.round((met.carbs / total) * 100),
      fat: Math.round((met.fat / total) * 100),
    }
  }, [data])

  const reducedMotion = usePrefersReducedMotion()

  const streak = useMemo(() => {
    if (!data || data.daily_totals.length === 0) return 0
    let count = 0
    const sorted = [...data.daily_totals].sort((a, b) => b.date.localeCompare(a.date))
    for (const d of sorted) {
      if (d.totals.calories >= data.goals.calories * 0.9) {
        count++
      } else {
        break
      }
    }
    return count
  }, [data])

  function toggleLine(key: string) {
    setVisibleLines((prev) => {
      const next = new Set(prev)
      if (next.has(key)) {
        next.delete(key)
      } else {
        next.add(key)
      }
      return next
    })
  }

  const showRightAxis = visibleLines.has('protein') || visibleLines.has('carbs') || visibleLines.has('fat')

  if (loading && !data) {
    return (
      <div className="flex h-64 items-center justify-center">
        <div className="h-8 w-8 animate-spin rounded-full border-2 border-primary border-t-transparent" />
      </div>
    )
  }

  return (
    <div className="space-y-6">
      {/* Macro Trends */}
      <Card className="border-border bg-card">
        <CardHeader>
          <div className="flex items-center justify-between">
            <CardTitle className="text-base text-foreground">Macro Trends</CardTitle>
            <div className="flex gap-1.5">
              {MACRO_LINES.map(({ key, label, color }) => (
                <button
                  key={key}
                  onClick={() => toggleLine(key)}
                  aria-pressed={visibleLines.has(key)}
                  className={`min-h-11 min-w-11 rounded-full px-3 py-1 text-xs font-medium transition-colors ${
                    visibleLines.has(key)
                      ? 'text-background'
                      : 'bg-background text-muted-foreground'
                  }`}
                  style={visibleLines.has(key) ? { backgroundColor: color } : undefined}
                >
                  {label}
                </button>
              ))}
            </div>
          </div>
        </CardHeader>
        <CardContent>
          {chartData.length === 0 ? (
            <p className="py-8 text-center text-sm text-muted-foreground">No data for this period</p>
          ) : (
            <ResponsiveContainer width="100%" height={280}>
              <LineChart data={chartData}>
                <CartesianGrid strokeDasharray="3 3" stroke="var(--border)" />
                <XAxis dataKey="date" stroke="var(--muted-foreground)" fontSize={12} />
                <YAxis
                  yAxisId="left"
                  stroke="var(--muted-foreground)"
                  fontSize={12}
                  hide={!visibleLines.has('calories')}
                />
                <YAxis
                  yAxisId="right"
                  orientation="right"
                  stroke="var(--muted-foreground)"
                  fontSize={12}
                  hide={!showRightAxis}
                  unit="g"
                />
                <Tooltip
                  contentStyle={{
                    backgroundColor: 'var(--popover)',
                    border: '1px solid var(--border)',
                    borderRadius: '8px',
                    color: 'var(--popover-foreground)',
                    fontSize: '12px',
                  }}
                />
                {MACRO_LINES.map(({ key, color, yAxisId, dash }) =>
                  visibleLines.has(key) ? (
                    <Line
                      key={key}
                      type="monotone"
                      dataKey={key}
                      yAxisId={yAxisId}
                      stroke={color}
                      strokeDasharray={dash}
                      isAnimationActive={!reducedMotion}
                      strokeWidth={2}
                      dot={{ fill: color, r: 3 }}
                      activeDot={{ r: 5 }}
                    />
                  ) : null,
                )}
                {data &&
                  MACRO_LINES.map(({ key, color, yAxisId }) =>
                    visibleLines.has(key) ? (
                      <ReferenceLine
                        key={`goal-${key}`}
                        yAxisId={yAxisId}
                        y={data.goals[key as keyof typeof data.goals]}
                        stroke={color}
                        strokeDasharray="6 4"
                        strokeOpacity={0.5}
                      />
                    ) : null,
                  )}
              </LineChart>
            </ResponsiveContainer>
          )}
        </CardContent>
      </Card>

      <div className="grid gap-6 sm:grid-cols-2">
        {/* Goal Achievement */}
        <Card className="border-border bg-card">
          <CardHeader>
            <CardTitle className="text-base text-foreground">Goal Achievement</CardTitle>
          </CardHeader>
          <CardContent className="space-y-4">
            {data && data.daily_totals.length > 0 ? (
              <>
                <GoalBar label="Calories" percent={goalAchievement.calories} color="var(--calories)" />
                <GoalBar label="Protein" percent={goalAchievement.protein} color="var(--protein)" />
                <GoalBar label="Carbs" percent={goalAchievement.carbs} color="var(--carbs)" />
                <GoalBar label="Fat" percent={goalAchievement.fat} color="var(--fat)" />
              </>
            ) : (
              <p className="py-4 text-center text-sm text-muted-foreground">No data for this period</p>
            )}
          </CardContent>
        </Card>

        {/* Streak */}
        <Card className="border-border bg-card">
          <CardHeader>
            <CardTitle className="text-base text-foreground">Current Streak</CardTitle>
          </CardHeader>
          <CardContent className="flex flex-col items-center justify-center py-6">
            <Flame className="mb-2 h-10 w-10 text-primary" />
            <p className="text-4xl font-bold text-foreground">{streak}</p>
            <p className="text-sm text-muted-foreground">
              {streak === 1 ? 'day' : 'days'} hitting calorie goal
            </p>
          </CardContent>
        </Card>
      </div>
    </div>
  )
}

function GoalBar({ label, percent, color }: { label: string; percent: number; color: string }) {
  return (
    <div>
      <div className="mb-1 flex justify-between text-sm">
        <span className="text-muted-foreground">{label}</span>
        <span className="text-foreground">{percent}%</span>
      </div>
      <div className="h-2.5 w-full overflow-hidden rounded-full bg-background">
        <div
          role="progressbar"
          aria-valuenow={percent}
          aria-valuemax={100}
          aria-label={`${label} goal achievement ${percent}%`}
          className="h-full rounded-full transition-all duration-500 ease-out motion-reduce:transition-none"
          style={{ width: `${Math.min(percent, 100)}%`, backgroundColor: color }}
        />
      </div>
    </div>
  )
}
