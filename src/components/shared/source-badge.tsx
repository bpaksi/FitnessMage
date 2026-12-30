import { Badge } from '@/components/ui/badge'
import type { Food } from '@/lib/types/food'

const SOURCE_LABELS: Record<Food['source'], string> = {
  openfoodfacts: 'Open Food Facts',
  usda: 'USDA',
  dsld: 'NIH DSLD',
  manual: 'Manual entry',
}

/** Where a food's values came from. */
export function SourceBadge({ source }: { source: Food['source'] }) {
  return (
    <Badge variant="outline" className="text-muted-foreground">
      <span className="sr-only">Source: </span>
      {SOURCE_LABELS[source]}
    </Badge>
  )
}
