'use client'

import { useSyncExternalStore } from 'react'
import { prefersReducedMotion, REDUCED_MOTION_QUERY } from '@/lib/utils/motion'

function subscribe(onChange: () => void) {
  const query = window.matchMedia(REDUCED_MOTION_QUERY)
  query.addEventListener('change', onChange)
  return () => query.removeEventListener('change', onChange)
}

export function usePrefersReducedMotion(): boolean {
  return useSyncExternalStore(subscribe, prefersReducedMotion, () => false)
}
