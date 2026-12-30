/** The synthetic sample day from docs/design/d1-identity. */
import type { MacroValues } from '@/components/shared/macro-summary'
import type { TimelineEntry } from '@/components/shared/timeline'

export const TARGETS = { calories: 2100, protein: 140, carbs: 230, fat: 70 }
export const TYPICAL: MacroValues = { calories: 1185, protein: 73, carbs: 148, fat: 32 }
export const ABOVE: MacroValues = { calories: 2435, protein: 131, carbs: 258, fat: 95 }
export const LONG_NAME =
  'Slow-cooked organic steel-cut overnight oats with wild blueberries, toasted pumpkin seeds and unsweetened Extracreamyoatmilkbeverage'

export const ENTRIES: TimelineEntry[] = [
  { id: 'trail', name: 'Trail mix', servingSize: '60 g', time: null, calories: 300, protein: 8, carbs: 27, fat: 19 },
  { id: 'bowl', name: 'Chicken grain bowl', servingSize: '1 bowl', time: '12:30', tag: 'Lunch', source: 'manual', calories: 610, protein: 46, carbs: 62, fat: 18 },
  { id: 'oats', name: 'Overnight oats', servingSize: '1 jar', time: '07:40', tag: 'Breakfast', source: 'openfoodfacts', calories: 420, protein: 24, carbs: 55, fat: 12 },
]
