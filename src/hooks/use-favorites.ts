import useSWR, { useSWRConfig } from 'swr'
import { apiClient, shouldRetrySwrError } from '@/lib/mobile/api-client'
import {
  favoritesKey,
  revalidateCacheKey,
  updateLoadedCache,
  type SwrMutateLike,
} from '@/lib/mobile/optimistic-log'
import type { Food } from '@/lib/types/food'

export function useFavorites() {
  const { cache, mutate: globalMutate } = useSWRConfig()
  const key = favoritesKey()
  const { data, error, isLoading, mutate } = useSWR<Food[]>(
    key,
    (url: string) => apiClient<Food[]>(url),
    { shouldRetryOnError: shouldRetrySwrError },
  )

  async function toggleFavorite(foodId: string, isFavorite: boolean) {
    const typedMutate = globalMutate as unknown as SwrMutateLike
    const cached = cache.get(key)?.data as Food[] | undefined
    const removedFood = isFavorite ? cached?.find((f) => f.id === foodId) : undefined
    const removedIndex = isFavorite && cached ? cached.findIndex((f) => f.id === foodId) : -1

    if (isFavorite) {
      updateLoadedCache<Food[]>(cache, typedMutate, key, (current) =>
        current.filter((f) => f.id !== foodId),
      )
    }

    try {
      if (isFavorite) {
        await apiClient('/api/foods/favorites', {
          method: 'DELETE',
          body: { food_id: foodId },
        })
      } else {
        await apiClient('/api/foods/favorites', {
          method: 'POST',
          body: { food_id: foodId },
        })
      }
      revalidateCacheKey(typedMutate, key)
    } catch (err) {
      if (isFavorite && removedFood) {
        updateLoadedCache<Food[]>(cache, typedMutate, key, (current) => {
          if (current.some((f) => f.id === foodId)) return current
          const idx = removedIndex >= 0 ? Math.min(removedIndex, current.length) : current.length
          return [...current.slice(0, idx), removedFood, ...current.slice(idx)]
        })
      }
      revalidateCacheKey(typedMutate, key)
      throw err
    }
  }

  return { favorites: data || [], error, isLoading, mutate, toggleFavorite }
}
