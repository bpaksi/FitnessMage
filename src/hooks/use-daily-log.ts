import useSWR from 'swr'
import { apiClient, shouldRetrySwrError } from '@/lib/mobile/api-client'
import type { DailyLogEntry } from '@/lib/types/log'

export function useDailyLog(date: string) {
  const { data, error, isLoading, mutate } = useSWR<DailyLogEntry[]>(
    date ? `/api/log?date=${date}` : null,
    (url: string) => apiClient<DailyLogEntry[]>(url),
    { shouldRetryOnError: shouldRetrySwrError },
  )

  return { entries: data || [], error, isLoading, mutate }
}
