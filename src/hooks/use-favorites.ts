import useSWR from 'swr'
import { apiClient, shouldRetrySwrError } from '@/lib/mobile/api-client'
import type { Food } from '@/lib/types/food'

export function useFavorites() {
  const { data, error, isLoading, mutate } = useSWR<Food[]>(
    '/api/foods/favorites',
    (url: string) => apiClient<Food[]>(url),
    { shouldRetryOnError: shouldRetrySwrError },
  )

  async function toggleFavorite(foodId: string, isFavorite: boolean) {
    const previousFoods = data || []

    if (isFavorite) {
      mutate(
        previousFoods.filter((f) => f.id !== foodId),
        false,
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
      await mutate()
    } catch (err) {
      if (isFavorite) {
        mutate(previousFoods, false)
      }
      throw err
    }
  }

  return { favorites: data || [], error, isLoading, mutate, toggleFavorite }
}
