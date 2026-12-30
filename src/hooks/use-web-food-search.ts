import { useEffect, useState } from 'react'
import { PROVIDER_STATUS_HEADER } from '@/lib/foods/provider-status'
import type { Food } from '@/lib/types/food'

const OFFLINE = 'Search failed. Check your connection and try again.'

interface Outcome {
  query: string
  results: Food[]
  searchError: string
  partial: boolean
}

const NONE: Outcome = { query: '', results: [], searchError: '', partial: false }

/** Debounced food search for the web app, which signs in with its session cookie. */
export function useWebFoodSearch(query: string) {
  const [outcome, setOutcome] = useState<Outcome>(NONE)
  const [searching, setSearching] = useState(false)

  useEffect(() => {
    // A slower, older search must not overwrite a newer one
    let stale = false
    const timer = setTimeout(async () => {
      if (query.length < 2) {
        setOutcome(NONE)
        setSearching(false)
        return
      }
      setSearching(true)
      let next: Outcome = { ...NONE, query }
      try {
        const res = await fetch(`/api/foods/search?q=${encodeURIComponent(query)}`)
        if (res.ok) {
          next.results = await res.json()
          next.partial = res.headers.get(PROVIDER_STATUS_HEADER) === 'unavailable'
        } else {
          next.searchError = (await res.json().catch(() => null))?.error ?? 'Search failed'
        }
      } catch {
        next = { ...next, searchError: OFFLINE }
      }
      if (stale) return
      setOutcome(next)
      setSearching(false)
    }, 300)
    return () => {
      stale = true
      clearTimeout(timer)
    }
  }, [query])

  // Nothing to report until the current query has been answered
  const current = query.length >= 2 && outcome.query === query ? outcome : NONE
  return {
    results: current.results,
    searchError: current.searchError,
    partial: current.partial,
    searched: current !== NONE,
    searching: query.length >= 2 && (searching || current === NONE),
  }
}
