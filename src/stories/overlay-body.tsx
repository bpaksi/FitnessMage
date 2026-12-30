import { CircleAlert } from 'lucide-react'
import { Input } from '@/components/ui/input'
import { Label } from '@/components/ui/label'

export interface OverlayStoryArgs {
  disabled?: boolean
  error?: boolean
}

/** Shared form body so the dialog and sheet states match. */
export function ServingField({ disabled, error }: OverlayStoryArgs) {
  return (
    <div className="flex flex-col gap-2">
      <Label htmlFor="servings">Servings</Label>
      <Input
        id="servings"
        inputMode="decimal"
        defaultValue={error ? '0' : '1'}
        disabled={disabled}
        aria-invalid={error || undefined}
        aria-describedby={error ? 'servings-error' : undefined}
      />
      {error && (
        <p id="servings-error" className="text-destructive flex items-center gap-1.5 text-sm">
          <CircleAlert aria-hidden="true" className="size-4" /> Servings must be more than 0.
        </p>
      )}
    </div>
  )
}
