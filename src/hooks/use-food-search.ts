import useSWR from 'swr'
import { ApiClientError, apiClient, shouldRetrySwrError } from '@/lib/mobile/api-client'
import { PROVIDER_STATUS_HEADER } from '@/lib/foods/provider-status'
import type { Food } from '@/lib/types/food'

async function searchFoods(url: string) {
  let partial = false
  const foods = await apiClient<Food[]>(url, {
    onResponse: (res) => {
      partial = res.headers.get(PROVIDER_STATUS_HEADER) === 'unavailable'
    },
  })
  return { foods, partial }
}

/** A provider outage is explained once; the user decides when to try again. */
function shouldRetry(err: unknown): boolean {
  if (err instanceof ApiClientError && err.code === 'PROVIDER_UNAVAILABLE') return false
  return shouldRetrySwrError(err)
}

export function useFoodSearch(query: string) {
  const trimmed = query.trim()
  const { data, error, isLoading, mutate } = useSWR(
    trimmed.length >= 2 ? `/api/foods/search?q=${encodeURIComponent(trimmed)}` : null,
    searchFoods,
    { dedupingInterval: 300, shouldRetryOnError: shouldRetry },
  )

  return { foods: data?.foods ?? [], partial: data?.partial ?? false, error, isLoading, mutate }
}
