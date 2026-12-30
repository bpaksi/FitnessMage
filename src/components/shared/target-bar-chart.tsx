'use client'

import { useId } from 'react'
import { BarChart3 } from 'lucide-react'
import { Bar, BarChart, ReferenceLine, ResponsiveContainer, XAxis, YAxis, type BarShapeProps } from 'recharts'
import { EmptyState } from '@/components/mobile/empty-state'
import { ChartFigure } from '@/components/shared/chart-figure'
import { usePrefersReducedMotion } from '@/hooks/use-prefers-reduced-motion'
import { formatNumber, percentOfTarget, roundTenth } from '@/lib/utils/nutrition-format'

export interface ChartDay {
  label: string
  /** Null when nothing was logged; never charted or averaged as zero. */
  value: number | null
  /** Still being logged, so left out of the average. */
  inProgress?: boolean
}

interface TargetBarChartProps {
  title: string
  days: ChartDay[]
  target: number
  /** With its leading space where one belongs, e.g. " kcal" or "g". */
  unit: string
  color: string
  isLoading?: boolean
  emptyCtaHref?: string
}

/** A round axis maximum, so the ticks read cleanly. */
function roundUpAxis(value: number): number {
  if (!(value > 0)) return 1
  const step = 10 ** Math.floor(Math.log10(value)) / 2
  return Math.ceil(value / step) * step
}

export function summarizeDays(days: ChartDay[], target: number, unit: string): string {
  const logged = days.filter((d) => d.value !== null)
  if (logged.length === 0) return 'Nothing logged in this period.'

  const complete = logged.filter((d) => !d.inProgress)
  const above = logged.filter((d) => target > 0 && roundTenth(d.value!) > target).length
  const parts = [`${logged.length} of ${days.length} days logged.`]
  if (complete.length > 0) {
    const mean = complete.reduce((sum, d) => sum + d.value!, 0) / complete.length
    // Whole numbers read best, unless rounding would hide an overage
    const hidesOverage = Math.round(mean) <= target && roundTenth(mean) > target
    const average = hidesOverage ? roundTenth(mean) : Math.round(mean)
    const percent = percentOfTarget(average, target)
    parts.push(
      `Average ${formatNumber(average)}${unit} a completed logged day` +
        (percent === null ? '.' : `, ${percent}% of the ${formatNumber(target)}${unit} target.`)
    )
  }
  if (target > 0) parts.push(`${above} ${above === 1 ? 'day' : 'days'} above target.`)
  return parts.join(' ')
}

export function TargetBarChart({ title, days, target, unit, color, isLoading = false, emptyCtaHref }: TargetBarChartProps) {
  const reducedMotion = usePrefersReducedMotion()
  const stripes = `stripes-${useId().replace(/:/g, '')}`

  if (isLoading) {
    return (
      <div role="status">
        <span className="sr-only">Loading {title}</span>
        <div aria-hidden="true" className="h-56 animate-pulse rounded-lg bg-card" />
      </div>
    )
  }

  const empty = days.every((d) => d.value === null)
  const rows = empty
    ? []
    : days.map((d) => ({
        label: d.label,
        value:
          d.value === null
            ? 'Not logged'
            : `${formatNumber(d.value)}${unit}` +
              (target > 0 ? ` · ${percentOfTarget(d.value, target)}%` : '') +
              (target > 0 && roundTenth(d.value) > target ? ' · above target' : '') +
              (d.inProgress ? ' · in progress' : ''),
      }))

  // Above target is striped and marked with ▲, so it does not rely on colour.
  const shape = ({ x, y, width, height, value }: BarShapeProps) => {
    const over = target > 0 && roundTenth(Number(value)) > target
    return (
      <g>
        <rect x={x} y={y} width={width} height={Math.max(height, 0)} rx={3} fill={over ? `url(#${stripes})` : color} />
        {over && (
          <text x={Number(x) + Number(width) / 2} y={Number(y) - 4} textAnchor="middle" fontSize={12} fill="var(--above-target)">
            ▲
          </text>
        )}
      </g>
    )
  }

  return (
    <ChartFigure title={title} summary={summarizeDays(days, target, unit)} columns={['Day', title]} rows={rows}
      message={
        empty && (
          <EmptyState
            icon={<BarChart3 size={32} />}
            message="Log a day to see it here"
            ctaLabel="Search foods"
            ctaHref={emptyCtaHref}
          />
        )
      }
    >
      {!empty && (
        <ResponsiveContainer width="100%" height={224} initialDimension={{ width: 320, height: 224 }}>
          <BarChart data={days} margin={{ top: 16, right: 8, bottom: 0, left: 0 }} accessibilityLayer={false}>
            <defs>
              <pattern id={stripes} width={6} height={6} patternUnits="userSpaceOnUse" patternTransform="rotate(45)">
                <rect width={6} height={6} fill="var(--above-target)" />
                <rect width={2} height={6} fill="var(--background)" />
              </pattern>
            </defs>
            <XAxis dataKey="label" interval={0} stroke="var(--muted-foreground)" fontSize={12} />
            <YAxis
              stroke="var(--muted-foreground)"
              fontSize={12}
              width={44}
              domain={[0, (max: number) => roundUpAxis(Math.max(max, target) * 1.05)]}
            />
            <Bar dataKey="value" shape={shape} isAnimationActive={!reducedMotion} />
            {target > 0 && (
              <ReferenceLine
                y={target}
                stroke="var(--foreground)"
                strokeDasharray="4 4"
                label={{ value: 'Target', position: 'insideTopRight', fill: 'var(--foreground)', fontSize: 12 }}
              />
            )}
          </BarChart>
        </ResponsiveContainer>
      )}
    </ChartFigure>
  )
}
