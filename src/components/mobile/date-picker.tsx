'use client'

import { DayPicker } from '@/components/shared/day-picker'
import { useMobileContext } from '@/contexts/mobile-context'

export function DatePicker() {
  const { today, selectedDate, setSelectedDate } = useMobileContext()

  return <DayPicker date={selectedDate} today={today} onDateChange={setSelectedDate} />
}
