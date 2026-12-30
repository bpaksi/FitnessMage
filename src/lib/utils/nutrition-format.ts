/** Totals keep tenths; showing whole numbers could hide an overage. */
export function roundTenth(value: number): number {
  return Math.round(value * 10) / 10
}

export function formatNumber(value: number): string {
  return roundTenth(value).toLocaleString('en-US')
}

/**
 * Whole percentage of a target, rounded away from 100% so "100%" never hides
 * a small shortfall or overage. Null when there is no target.
 */
export function percentOfTarget(current: number, target: number): number | null {
  if (!(target > 0)) return null
  const value = roundTenth(current)
  // Whole tenths avoid float noise: 9.2 of 20 is 46%, not 45%
  const percent = (Math.round(value * 10) * 10) / target
  return value > target ? Math.ceil(percent) : Math.floor(percent)
}

/** Every food name carries its serving. */
export function foodLabel(name: string, servingSize: string | null | undefined): string {
  return `${name} (${servingSize || 'serving not specified'})`
}
