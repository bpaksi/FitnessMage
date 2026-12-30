import useSWR from 'swr'
import { apiClient, shouldRetrySwrError } from '@/lib/mobile/api-client'
import type { Meal } from '@/lib/types/meal'

export function useMeals() {
  const { data, error, isLoading, mutate } = useSWR<Meal[]>(
    '/api/meals',
    (url: string) => apiClient<Meal[]>(url),
    { shouldRetryOnError: shouldRetrySwrError },
  )

  return { meals: data || [], error, isLoading, mutate }
}
