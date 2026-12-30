'use client'

import { useId, useRef } from 'react'
import { Trash2, Utensils } from 'lucide-react'
import { EmptyState } from '@/components/mobile/empty-state'
import { Badge } from '@/components/ui/badge'
import { Button } from '@/components/ui/button'
import { SourceBadge } from '@/components/shared/source-badge'
import type { MacroValues } from '@/components/shared/macro-summary'
import type { Food } from '@/lib/types/food'
import { foodLabel, formatNumber } from '@/lib/utils/nutrition-format'
import { vibrate } from '@/lib/utils/haptics'

export interface TimelineEntry extends MacroValues {
  id: string
  name: string
  /** The amount eaten or the serving, e.g. "1 jar". */
  servingSize: string | null
  /** Local wall-clock time, or null when unknown. */
  time: string | null
  /** Optional meal tag. */
  tag?: string
  source?: Food['source']
  /** Saved on this device but not yet confirmed by the server. */
  unconfirmed?: boolean
}

interface TimelineProps {
  entries: TimelineEntry[]
  onOpen: (entry: TimelineEntry) => void
  onRemove: (entry: TimelineEntry) => void
  isLoading?: boolean
  /** Deleting needs a connection. */
  offline?: boolean
  emptyCtaHref?: string
}

function macroLine({ calories, protein, carbs, fat }: MacroValues) {
  const grams = (letter: string, value: number | null) =>
    `${letter} ${value === null ? 'not available' : `${formatNumber(value)}g`}`
  return [
    calories === null ? 'Calories not available' : `${formatNumber(calories)} kcal`,
    grams('Protein', protein),
    grams('Carbs', carbs),
    grams('Fat', fat),
  ].join(' · ')
}

export function Timeline({ entries, onOpen, onRemove, isLoading = false, offline = false, emptyCtaHref }: TimelineProps) {
  const headingId = useId()
  const sectionRef = useRef<HTMLElement>(null)

  /** Keep keyboard focus in the list when the focused row is about to go. */
  function focusNeighbour(index: number) {
    const rows = sectionRef.current?.querySelectorAll<HTMLElement>('[data-timeline-open]')
    const neighbour = rows?.[index + 1] ?? rows?.[index - 1]
    ;(neighbour ?? sectionRef.current)?.focus()
  }

  return (
    <section ref={sectionRef} tabIndex={-1} aria-labelledby={headingId} className="space-y-2">
      <h2 id={headingId} className="text-base font-semibold">
        Timeline
      </h2>
      {offline && entries.length > 0 && (
        <p className="text-xs text-muted-foreground">Offline, deleting unavailable</p>
      )}
      {isLoading ? (
        <div role="status" className="space-y-2">
          <span className="sr-only">Loading entries</span>
          {[1, 2, 3].map((i) => (
            <div key={i} aria-hidden="true" className="h-16 animate-pulse rounded-lg bg-card" />
          ))}
        </div>
      ) : entries.length === 0 ? (
        <EmptyState
          icon={<Utensils size={32} />}
          message="Nothing logged yet"
          ctaLabel="Search foods"
          ctaHref={emptyCtaHref}
        />
      ) : (
        <ol className="divide-y divide-border">
          {entries.map((entry, index) => (
            <TimelineRow
              key={entry.id}
              entry={entry}
              offline={offline}
              onOpen={() => onOpen(entry)}
              onRemove={() => {
                focusNeighbour(index)
                onRemove(entry)
              }}
            />
          ))}
        </ol>
      )}
    </section>
  )
}

interface TimelineRowProps {
  entry: TimelineEntry
  offline: boolean
  onOpen: () => void
  onRemove: () => void
}

function TimelineRow({ entry, offline, onOpen, onRemove }: TimelineRowProps) {
  const label = foodLabel(entry.name, entry.servingSize)

  return (
    <li className="flex items-start gap-1 py-1">
      <Button
        data-timeline-open
        variant="ghost"
        className="h-auto min-h-11 min-w-0 flex-1 flex-col items-start gap-1 whitespace-normal px-2 py-2 text-left"
        onClick={onOpen}
      >
        <span className="text-xs font-normal tabular-nums text-muted-foreground">
          {entry.time ?? 'Time unknown'}
        </span>
        <span className="w-full break-words">{label}</span>
        <span className="w-full text-xs font-normal tabular-nums text-muted-foreground">{macroLine(entry)}</span>
        {(entry.tag || entry.source || entry.unconfirmed) && (
          <span className="flex flex-wrap gap-1">
            {entry.tag && <Badge variant="secondary">{entry.tag}</Badge>}
            {entry.source && <SourceBadge source={entry.source} />}
            {entry.unconfirmed && <Badge variant="outline">Not saved yet</Badge>}
          </span>
        )}
      </Button>
      <Button
        variant="ghost"
        size="icon"
        className="text-muted-foreground aria-disabled:cursor-default aria-disabled:opacity-30"
        aria-label={`Delete ${label}`}
        aria-disabled={offline}
        onClick={() => {
          if (offline) return
          vibrate()
          onRemove()
        }}
      >
        <Trash2 aria-hidden="true" />
      </Button>
    </li>
  )
}
