'use client'

import { useId } from 'react'
import { Plus, Star } from 'lucide-react'
import { EmptyState } from '@/components/mobile/empty-state'
import { Button } from '@/components/ui/button'
import { foodLabel, formatNumber } from '@/lib/utils/nutrition-format'
import { vibrate } from '@/lib/utils/haptics'

export interface UsualItem {
  id: string
  name: string
  servingSize: string | null
  calories: number | null
}

interface UsualsProps {
  items: UsualItem[]
  onLog: (item: UsualItem) => void
  /** The item being saved; further taps on it are ignored. */
  pendingId?: string
  isLoading?: boolean
  offline?: boolean
  /** Today shows at most four (D1). */
  limit?: number
  emptyCtaHref?: string
}

export function Usuals({ items, onLog, pendingId, isLoading = false, offline = false, limit = 4, emptyCtaHref }: UsualsProps) {
  const headingId = useId()
  return (
    <section aria-labelledby={headingId} className="space-y-2">
      <h2 id={headingId} className="text-base font-semibold">
        Usuals <span className="font-sans text-xs font-normal text-muted-foreground">· {offline ? 'offline, logging unavailable' : 'one tap logs'}</span>
      </h2>
      {isLoading ? (
        <div role="status" className="grid grid-cols-[repeat(auto-fit,minmax(10rem,1fr))] gap-2">
          <span className="sr-only">Loading usuals</span>
          {[1, 2].map((i) => (
            <div key={i} aria-hidden="true" className="h-16 animate-pulse rounded-lg bg-card" />
          ))}
        </div>
      ) : items.length === 0 ? (
        <EmptyState
          icon={<Star size={32} />}
          message="No usuals yet. Pin a food or meal and it appears here."
          ctaLabel="Find a food"
          ctaHref={emptyCtaHref}
        />
      ) : (
        <ul className="grid grid-cols-[repeat(auto-fit,minmax(10rem,1fr))] gap-2">
          {items.slice(0, limit).map((item) => {
            const pending = item.id === pendingId
            return (
              <li key={item.id} className="flex min-w-0">
                <Button
                  variant="outline"
                  className="h-auto min-h-16 w-full min-w-0 justify-between gap-2 whitespace-normal py-2 text-left aria-disabled:cursor-default aria-disabled:opacity-50"
                  aria-disabled={pending || offline}
                  onClick={() => {
                    if (pending || offline) return
                    vibrate()
                    onLog(item)
                  }}
                >
                  <span className="min-w-0 break-words">
                    <span className="sr-only">Log </span>
                    {foodLabel(item.name, item.servingSize)}
                    <span className="block text-xs font-normal tabular-nums text-muted-foreground">
                      {pending
                        ? 'Logging…'
                        : item.calories === null
                          ? 'Calories not available'
                          : `${formatNumber(item.calories)} kcal`}
                    </span>
                  </span>
                  <Plus aria-hidden="true" className="text-primary" />
                </Button>
              </li>
            )
          })}
        </ul>
      )}
    </section>
  )
}
