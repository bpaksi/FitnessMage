export const REDUCED_MOTION_QUERY = '(prefers-reduced-motion: reduce)'

/** For motion driven from JavaScript, which the CSS override cannot reach. */
export function prefersReducedMotion(): boolean {
  return typeof window !== 'undefined' && !!window.matchMedia?.(REDUCED_MOTION_QUERY).matches
}

export function scrollBehavior(): ScrollBehavior {
  return prefersReducedMotion() ? 'auto' : 'smooth'
}
