'use client'

import { useEffect, useState, useMemo } from 'react'
import { Pill, AlertTriangle } from 'lucide-react'
import { Card, CardContent, CardHeader, CardTitle } from '@/components/ui/card'
import {
  getBrowserTimeZone,
  TIMEZONE_HEADER,
  type CalendarDate,
} from '@/lib/utils/calendar-date'
import type { ReportRange, NutrientReportData, NutrientReportEntry } from '@/lib/types/report'

interface NutrientsSectionProps {
  range: ReportRange
  today: CalendarDate
}

function getStatusColor(percentDV: number): string {
  if (percentDV < 50) return 'var(--destructive)'
  if (percentDV < 80) return 'var(--warning)'
  if (percentDV <= 150) return 'var(--success)'
  return 'var(--above-target)'
}

export function NutrientsSection({ range, today }: NutrientsSectionProps) {
  const [data, setData] = useState<NutrientReportData | null>(null)
  const [loading, setLoading] = useState(true)

  useEffect(() => {
    const controller = new AbortController()
    let active = true

    async function fetchNutrients() {
      setLoading(true)
      try {
        const timeZone = getBrowserTimeZone()
        const params = new URLSearchParams({ range, today })
        const res = await fetch(`/api/log/report/nutrients?${params.toString()}`, {
          headers: timeZone ? { [TIMEZONE_HEADER]: timeZone } : undefined,
          signal: controller.signal,
        })
        if (active && res.ok) {
          const report: NutrientReportData = await res.json()
          if (active) setData(report)
        }
      } catch (err) {
        if (err instanceof DOMException && err.name === 'AbortError') return
      } finally {
        if (active) setLoading(false)
      }
    }

    fetchNutrients()
    return () => {
      active = false
      controller.abort()
    }
  }, [range, today])

  const vitamins = useMemo(
    () => data?.nutrients.filter((n) => n.category === 'vitamin') ?? [],
    [data],
  )

  const minerals = useMemo(
    () => data?.nutrients.filter((n) => n.category === 'mineral') ?? [],
    [data],
  )

  const deficiencyCount = useMemo(
    () => data?.nutrients.filter((n) => n.percentDV < 50).length ?? 0,
    [data],
  )

  if (loading && !data) {
    return (
      <div className="flex h-64 items-center justify-center">
        <div className="h-8 w-8 animate-spin rounded-full border-2 border-primary border-t-transparent" />
      </div>
    )
  }

  if (!data || data.days_with_data === 0) {
    return (
      <Card className="border-border bg-card">
        <CardContent className="flex flex-col items-center justify-center py-16">
          <Pill className="mb-3 h-10 w-10 text-muted-foreground" />
          <p className="text-sm font-medium text-foreground">No nutrient data for this period</p>
          <p className="mt-1 text-xs text-muted-foreground">Log foods with detailed nutrition to see your micronutrient intake</p>
        </CardContent>
      </Card>
    )
  }

  return (
    <div className="space-y-6">
      {deficiencyCount > 0 && (
        <div className="flex items-center gap-2 rounded-lg border border-destructive/30 bg-destructive/10 px-4 py-3">
          <AlertTriangle className="h-4 w-4 shrink-0 text-destructive" />
          <p className="text-sm text-destructive">
            {deficiencyCount} nutrient{deficiencyCount === 1 ? '' : 's'} below 50% of daily value
          </p>
        </div>
      )}

      <p className="text-xs text-muted-foreground">
        Daily averages based on {data.days_with_data} day{data.days_with_data === 1 ? '' : 's'} with data
      </p>

      <NutrientGroup title="Vitamins" nutrients={vitamins} />
      <NutrientGroup title="Minerals" nutrients={minerals} />
    </div>
  )
}

function NutrientGroup({ title, nutrients }: { title: string; nutrients: NutrientReportEntry[] }) {
  if (nutrients.length === 0) return null

  return (
    <Card className="border-border bg-card">
      <CardHeader>
        <CardTitle className="text-base text-foreground">{title}</CardTitle>
      </CardHeader>
      <CardContent className="space-y-4">
        {nutrients.map((n) => (
          <NutrientBar key={n.key} nutrient={n} />
        ))}
      </CardContent>
    </Card>
  )
}

function NutrientBar({ nutrient }: { nutrient: NutrientReportEntry }) {
  const color = getStatusColor(nutrient.percentDV)
  const clampedPercent = Math.min(nutrient.percentDV, 100)

  return (
    <div>
      <div className="mb-1 flex justify-between text-sm">
        <span className="text-muted-foreground">{nutrient.label}</span>
        <span className="text-foreground">
          {nutrient.dailyAverage}{nutrient.unit}
          <span className="ml-1 text-muted-foreground">({nutrient.percentDV}% DV)</span>
        </span>
      </div>
      <div className="h-2.5 w-full overflow-hidden rounded-full bg-background">
        <div
          role="progressbar"
          aria-valuenow={nutrient.dailyAverage}
          aria-valuemax={nutrient.dailyValue}
          aria-label={`${nutrient.label} ${nutrient.percentDV}% of daily value`}
          className="h-full rounded-full transition-all duration-500 ease-out motion-reduce:transition-none"
          style={{ width: `${clampedPercent}%`, backgroundColor: color }}
        />
      </div>
    </div>
  )
}
