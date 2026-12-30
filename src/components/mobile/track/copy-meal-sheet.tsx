'use client'

import { useState, useRef } from 'react'
import { Drawer, DrawerContent, DrawerHeader, DrawerTitle } from '@/components/ui/drawer'
import { Button } from '@/components/ui/button'
import { Input } from '@/components/ui/input'
import { Label } from '@/components/ui/label'
import {
  Select,
  SelectContent,
  SelectItem,
  SelectTrigger,
  SelectValue,
} from '@/components/ui/select'
import { RequestErrorBanner } from '@/components/mobile/request-error-banner'
import { createIdempotencyKey } from '@/lib/mobile/api-client'
import { addCalendarDays } from '@/lib/utils/calendar-date'
import type { SheetActionResult } from './edit-entry-sheet'
import type { MealType } from '@/lib/types/log'

interface CopyMealSheetProps {
  targetDate: string
  open: boolean
  onClose: () => void
  onCopy: (
    sourceDate: string,
    sourceMealType: MealType,
    targetMealType: MealType,
    idempotencyKey?: string,
  ) => Promise<SheetActionResult>
}

export function CopyMealSheet({ targetDate, open, onClose, onCopy }: CopyMealSheetProps) {
  const [sourceDate, setSourceDate] = useState(() => addCalendarDays(targetDate, -1))
  const [sourceMealType, setSourceMealType] = useState<MealType>('breakfast')
  const [targetMealType, setTargetMealType] = useState<MealType>('breakfast')
  const [copying, setCopying] = useState(false)
  const [error, setError] = useState<string | null>(null)
  const operationRef = useRef<{ signature: string; key: string } | null>(null)

  async function handleCopy() {
    if (copying) return
    const signature = `${sourceDate}|${sourceMealType}|${targetDate}|${targetMealType}`
    if (!operationRef.current || operationRef.current.signature !== signature) {
      operationRef.current = { signature, key: createIdempotencyKey() }
    }
    setCopying(true)
    setError(null)
    const result = await onCopy(
      sourceDate,
      sourceMealType,
      targetMealType,
      operationRef.current.key,
    )
    setCopying(false)
    if (result.ok) {
      operationRef.current = null
    } else if (!result.isAuthLoss) {
      setError(result.errorMessage ?? 'Unable to copy meal. Please try again.')
    }
  }

  return (
    <Drawer
      open={open}
      onOpenChange={(o) => {
        if (!o && !copying) {
          operationRef.current = null
          setError(null)
          onClose()
        }
      }}
    >
      <DrawerContent className="border-border bg-card">
        <DrawerHeader>
          <DrawerTitle className="text-foreground">Copy Meal</DrawerTitle>
        </DrawerHeader>
        <div className="space-y-4 px-4 pb-8">
          {error && (
            <RequestErrorBanner message={error} onRetry={handleCopy} retrying={copying} />
          )}

          <div className="space-y-1.5">
            <Label className="text-muted-foreground">From date</Label>
            <Input
              type="date"
              aria-label="Copy from date"
              value={sourceDate}
              onChange={(e) => setSourceDate(e.target.value)}
              max={targetDate}
              className="bg-background text-foreground"
            />
          </div>
          <div className="space-y-1.5">
            <Label className="text-muted-foreground">From meal</Label>
            <Select value={sourceMealType} onValueChange={(v) => setSourceMealType(v as MealType)}>
              <SelectTrigger aria-label="From meal" className="bg-background text-foreground">
                <SelectValue />
              </SelectTrigger>
              <SelectContent className="border-border bg-card">
                <SelectItem value="breakfast" className="text-foreground">Breakfast</SelectItem>
                <SelectItem value="lunch" className="text-foreground">Lunch</SelectItem>
                <SelectItem value="dinner" className="text-foreground">Dinner</SelectItem>
                <SelectItem value="snack" className="text-foreground">Snack</SelectItem>
              </SelectContent>
            </Select>
          </div>
          <div className="space-y-1.5">
            <Label className="text-muted-foreground">To meal</Label>
            <Select value={targetMealType} onValueChange={(v) => setTargetMealType(v as MealType)}>
              <SelectTrigger aria-label="To meal" className="bg-background text-foreground">
                <SelectValue />
              </SelectTrigger>
              <SelectContent className="border-border bg-card">
                <SelectItem value="breakfast" className="text-foreground">Breakfast</SelectItem>
                <SelectItem value="lunch" className="text-foreground">Lunch</SelectItem>
                <SelectItem value="dinner" className="text-foreground">Dinner</SelectItem>
                <SelectItem value="snack" className="text-foreground">Snack</SelectItem>
              </SelectContent>
            </Select>
          </div>
          <Button
            onClick={handleCopy}
            disabled={copying}
            className="w-full bg-primary text-primary-foreground hover:bg-primary/90"
          >
            {copying ? 'Copying...' : 'Copy Meal'}
          </Button>
        </div>
      </DrawerContent>
    </Drawer>
  )
}
