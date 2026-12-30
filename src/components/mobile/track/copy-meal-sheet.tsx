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
      <DrawerContent className="border-[#1e293b] bg-[#0f172a]">
        <DrawerHeader>
          <DrawerTitle className="text-[#f8fafc]">Copy Meal</DrawerTitle>
        </DrawerHeader>
        <div className="space-y-4 px-4 pb-8">
          {error && (
            <RequestErrorBanner message={error} onRetry={handleCopy} retrying={copying} />
          )}

          <div className="space-y-1.5">
            <Label className="text-[#94a3b8]">From date</Label>
            <Input
              type="date"
              value={sourceDate}
              onChange={(e) => setSourceDate(e.target.value)}
              max={targetDate}
              className="border-[#1e293b] bg-[#020817] text-[#f8fafc]"
            />
          </div>
          <div className="space-y-1.5">
            <Label className="text-[#94a3b8]">From meal</Label>
            <Select value={sourceMealType} onValueChange={(v) => setSourceMealType(v as MealType)}>
              <SelectTrigger className="border-[#1e293b] bg-[#020817] text-[#f8fafc]">
                <SelectValue />
              </SelectTrigger>
              <SelectContent className="border-[#1e293b] bg-[#0f172a]">
                <SelectItem value="breakfast" className="text-[#f8fafc]">Breakfast</SelectItem>
                <SelectItem value="lunch" className="text-[#f8fafc]">Lunch</SelectItem>
                <SelectItem value="dinner" className="text-[#f8fafc]">Dinner</SelectItem>
                <SelectItem value="snack" className="text-[#f8fafc]">Snack</SelectItem>
              </SelectContent>
            </Select>
          </div>
          <div className="space-y-1.5">
            <Label className="text-[#94a3b8]">To meal</Label>
            <Select value={targetMealType} onValueChange={(v) => setTargetMealType(v as MealType)}>
              <SelectTrigger className="border-[#1e293b] bg-[#020817] text-[#f8fafc]">
                <SelectValue />
              </SelectTrigger>
              <SelectContent className="border-[#1e293b] bg-[#0f172a]">
                <SelectItem value="breakfast" className="text-[#f8fafc]">Breakfast</SelectItem>
                <SelectItem value="lunch" className="text-[#f8fafc]">Lunch</SelectItem>
                <SelectItem value="dinner" className="text-[#f8fafc]">Dinner</SelectItem>
                <SelectItem value="snack" className="text-[#f8fafc]">Snack</SelectItem>
              </SelectContent>
            </Select>
          </div>
          <Button
            onClick={handleCopy}
            disabled={copying}
            className="w-full bg-[#3b82f6] text-white hover:bg-[#2563eb]"
          >
            {copying ? 'Copying...' : 'Copy Meal'}
          </Button>
        </div>
      </DrawerContent>
    </Drawer>
  )
}
