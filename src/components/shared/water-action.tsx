'use client'

import { Droplets } from 'lucide-react'
import { Button } from '@/components/ui/button'
import { formatNumber, percentOfTarget } from '@/lib/utils/nutrition-format'
import { vibrate } from '@/lib/utils/haptics'

interface WaterActionProps {
  /** Glasses logged today; null while unknown. */
  logged: number | null
  target: number
  onAdd: () => void
  pending?: boolean
  offline?: boolean
}

/** One-tap water. The caller offers Undo with showUndoableToast. */
export function WaterAction({ logged, target, onAdd, pending = false, offline = false }: WaterActionProps) {
  const blocked = pending || offline
  const percent = logged === null ? null : percentOfTarget(logged, target)

  return (
    <Button
      variant="outline"
      className="h-auto min-h-11 flex-wrap justify-start gap-x-2 whitespace-normal py-2 text-left aria-disabled:cursor-default aria-disabled:opacity-50"
      aria-disabled={blocked}
      onClick={() => {
        if (blocked) return
        vibrate()
        onAdd()
      }}
    >
      <Droplets aria-hidden="true" className="text-water" />
      <span>{pending ? 'Adding water…' : 'Add water'}</span>
      <span className="tabular-nums text-muted-foreground">
        {logged === null
          ? 'total not available'
          : target > 0
            ? `${formatNumber(logged)} of ${formatNumber(target)} glasses · ${percent}%`
            : `${formatNumber(logged)} glasses`}
      </span>
      {offline && <span className="text-muted-foreground">· offline</span>}
    </Button>
  )
}
