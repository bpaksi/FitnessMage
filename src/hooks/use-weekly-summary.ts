import useSWR from 'swr'
import { apiClient, shouldRetrySwrError } from '@/lib/mobile/api-client'

interface WeekDay {
  date: string
  totals: { calories: number; protein: number; carbs: number; fat: number; water: number } | null
}

interface WeeklySummary {
  dates: string[]
  days: WeekDay[]
  goals: { calories: number; protein: number; carbs: number; fat: number; water: number }
}

export function useWeeklySummary(weekOf: string) {
  const { data, error, isLoading, mutate } = useSWR<WeeklySummary>(
    weekOf ? `/api/log/weekly?weekOf=${weekOf}` : null,
    (url: string) => apiClient<WeeklySummary>(url),
    { shouldRetryOnError: shouldRetrySwrError },
  )

  return { weekly: data, error, isLoading, mutate }
}
