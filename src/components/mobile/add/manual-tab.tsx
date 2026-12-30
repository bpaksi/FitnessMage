'use client'

import { scrollBehavior } from '@/lib/utils/motion'
import { useRef, useState } from 'react'
import { useForm, Controller } from 'react-hook-form'
import { ChevronDown, Pill } from 'lucide-react'
import { Button } from '@/components/ui/button'
import { Input } from '@/components/ui/input'
import { Label } from '@/components/ui/label'
import { Collapsible, CollapsibleContent, CollapsibleTrigger } from '@/components/ui/collapsible'
import { RequestErrorBanner } from '@/components/mobile/request-error-banner'
import { ServingSizeInput } from './serving-size-input'

export interface ManualFoodValues {
  name: string
  brand?: string
  serving_size: string
  calories: number
  protein: number
  carbs: number
  fat: number
  barcode?: string
  category?: 'food' | 'supplement'
  // Standard nutrition label
  fiber?: number
  sugar?: number
  sodium?: number
  saturated_fat?: number
  trans_fat?: number
  cholesterol?: number
  potassium?: number
  // Vitamins
  vitamin_d?: number
  vitamin_a?: number
  vitamin_c?: number
  vitamin_e?: number
  vitamin_k?: number
  vitamin_b12?: number
  vitamin_b6?: number
  thiamin?: number
  riboflavin?: number
  niacin?: number
  folate?: number
  choline?: number
  // Minerals
  calcium?: number
  iron?: number
  magnesium?: number
  zinc?: number
  phosphorus?: number
  copper?: number
  selenium?: number
  manganese?: number
  // Other
  monounsaturated_fat?: number
  polyunsaturated_fat?: number
  caffeine?: number
}

interface ManualTabProps {
  initialBarcode?: string
  onSubmit: (values: ManualFoodValues) => void
  loading?: boolean
  errorMessage?: string | null
}

const INPUT_CLASS = 'bg-background text-foreground'

function NutrientInput({ label, name, step = '0.1', register }: { label: string; name: keyof ManualFoodValues; step?: string; register: ReturnType<typeof useForm<ManualFoodValues>>['register'] }) {
  return (
    <div className="space-y-1.5">
      <Label htmlFor={`manual-${name}`} className="text-muted-foreground text-xs">{label}</Label>
      <Input id={`manual-${name}`} type="number" step={step} {...register(name, { valueAsNumber: true })} placeholder="0" className={INPUT_CLASS} />
    </div>
  )
}

export function ManualTab({
  initialBarcode,
  onSubmit,
  loading,
  errorMessage,
}: ManualTabProps) {
  const [moreOpen, setMoreOpen] = useState(false)
  const [extendedOpen, setExtendedOpen] = useState(false)
  const [category, setCategory] = useState<'food' | 'supplement'>('food')
  const moreRef = useRef<HTMLDivElement>(null)
  const extendedRef = useRef<HTMLDivElement>(null)
  const {
    register,
    handleSubmit,
    control,
    setValue,
    formState: { errors },
  } = useForm<ManualFoodValues>({
    defaultValues: {
      barcode: initialBarcode || '',
      serving_size: '1 serving',
      category: 'food',
    },
  })

  function onValid(values: ManualFoodValues) {
    onSubmit(values)
  }

  const errorClass = 'text-xs text-destructive mt-1'
  const isSupplement = category === 'supplement'

  return (
    <form onSubmit={handleSubmit(onValid)} className="space-y-4">
      {errorMessage && (
        <RequestErrorBanner
          message={errorMessage}
          onRetry={() => void handleSubmit(onValid)()}
          retrying={loading}
        />
      )}
      <div className="flex gap-1 rounded-lg border border-border bg-card p-1">
        <button
          type="button"
          aria-pressed={category === 'food'}
          onClick={() => {
            setCategory('food')
            setValue('category', 'food')
            navigator.vibrate?.(50)
          }}
          className={`min-h-11 flex-1 rounded-md px-3 py-2 text-sm font-medium transition-all ${
            category === 'food'
              ? 'bg-primary text-primary-foreground shadow-sm'
              : 'text-muted-foreground'
          }`}
        >
          Food
        </button>
        <button
          type="button"
          aria-pressed={category === 'supplement'}
          onClick={() => {
            setCategory('supplement')
            setValue('category', 'supplement')
            setValue('serving_size', '1 capsule')
            navigator.vibrate?.(50)
          }}
          className={`min-h-11 flex-1 rounded-md px-3 py-2 text-sm font-medium transition-all ${
            category === 'supplement'
              ? 'bg-supplement text-primary-foreground shadow-sm'
              : 'text-muted-foreground'
          }`}
        >
          <Pill size={14} className="mr-1 inline" />
          Supplement
        </button>
      </div>

      <div className="space-y-1.5">
        <Label htmlFor="manual-name" className="text-muted-foreground">Name</Label>
        <Input id="manual-name" {...register('name')} placeholder={isSupplement ? 'e.g., Daily Multivitamin' : 'e.g., My Smoothie'} className={INPUT_CLASS} />
        {errors.name && <p className={errorClass}>{errors.name.message}</p>}
      </div>

      <div className="space-y-1.5">
        <Label htmlFor="manual-brand-optional" className="text-muted-foreground">Brand (optional)</Label>
        <Input id="manual-brand-optional" {...register('brand')} placeholder={isSupplement ? 'e.g., Nature Made' : 'e.g., Homemade'} className={INPUT_CLASS} />
      </div>

      <div className="space-y-1.5">
        <Label className="text-muted-foreground">Serving Size</Label>
        <Controller
          control={control}
          name="serving_size"
          render={({ field }) => (
            <ServingSizeInput value={field.value} onChange={field.onChange} />
          )}
        />
        {errors.serving_size && <p className={errorClass}>{errors.serving_size.message}</p>}
      </div>

      {/* Primary fields: macros for food, vitamins/minerals for supplements */}
      {isSupplement ? (
        <div className="grid grid-cols-2 gap-3">
          <NutrientInput register={register} label="Vitamin D (mcg)" name="vitamin_d" />
          <NutrientInput register={register} label="Vitamin C (mg)" name="vitamin_c" />
          <NutrientInput register={register} label="Vitamin B12 (mcg)" name="vitamin_b12" step="0.01" />
          <NutrientInput register={register} label="Calcium (mg)" name="calcium" step="1" />
          <NutrientInput register={register} label="Iron (mg)" name="iron" />
          <NutrientInput register={register} label="Magnesium (mg)" name="magnesium" step="1" />
          <NutrientInput register={register} label="Zinc (mg)" name="zinc" />
          <NutrientInput register={register} label="Folate (mcg)" name="folate" step="1" />
        </div>
      ) : (
        <div className="grid grid-cols-2 gap-3">
          <div className="space-y-1.5">
            <Label htmlFor="manual-calories" className="text-muted-foreground">Calories</Label>
            <Input id="manual-calories" type="number" {...register('calories', { valueAsNumber: true })} placeholder="0" className={INPUT_CLASS} />
          </div>
          <div className="space-y-1.5">
            <Label htmlFor="manual-protein-g" className="text-muted-foreground">Protein (g)</Label>
            <Input id="manual-protein-g" type="number" step="0.1" {...register('protein', { valueAsNumber: true })} placeholder="0" className={INPUT_CLASS} />
          </div>
          <div className="space-y-1.5">
            <Label htmlFor="manual-carbs-g" className="text-muted-foreground">Carbs (g)</Label>
            <Input id="manual-carbs-g" type="number" step="0.1" {...register('carbs', { valueAsNumber: true })} placeholder="0" className={INPUT_CLASS} />
          </div>
          <div className="space-y-1.5">
            <Label htmlFor="manual-fat-g" className="text-muted-foreground">Fat (g)</Label>
            <Input id="manual-fat-g" type="number" step="0.1" {...register('fat', { valueAsNumber: true })} placeholder="0" className={INPUT_CLASS} />
          </div>
        </div>
      )}

      {isSupplement ? (
        <>
          {/* Supplement: single "More" with remaining vitamins/minerals + macros */}
          <Collapsible open={moreOpen} onOpenChange={(open) => {
            setMoreOpen(open)
            if (open) {
              setTimeout(() => moreRef.current?.scrollIntoView({ behavior: scrollBehavior(), block: 'start' }), 100)
            }
          }}>
            <CollapsibleTrigger className="flex min-h-11 w-full items-center gap-2 py-2 text-sm text-muted-foreground transition-colors hover:text-foreground">
              <ChevronDown size={16} className={`transition-transform ${moreOpen ? 'rotate-180' : ''}`} />
              More Vitamins & Minerals
            </CollapsibleTrigger>
            <CollapsibleContent ref={moreRef} className="space-y-4 pt-2">
              <div className="grid grid-cols-3 gap-3">
                <NutrientInput register={register} label="Vitamin A (mcg)" name="vitamin_a" />
                <NutrientInput register={register} label="Vitamin E (mg)" name="vitamin_e" />
                <NutrientInput register={register} label="Vitamin K (mcg)" name="vitamin_k" />
              </div>
              <div className="grid grid-cols-3 gap-3">
                <NutrientInput register={register} label="Thiamin (mg)" name="thiamin" step="0.01" />
                <NutrientInput register={register} label="Riboflavin (mg)" name="riboflavin" step="0.01" />
                <NutrientInput register={register} label="Niacin (mg)" name="niacin" />
              </div>
              <div className="grid grid-cols-3 gap-3">
                <NutrientInput register={register} label="B6 (mg)" name="vitamin_b6" step="0.01" />
                <NutrientInput register={register} label="Choline (mg)" name="choline" step="1" />
                <NutrientInput register={register} label="Potassium (mg)" name="potassium" step="1" />
              </div>
              <div className="grid grid-cols-3 gap-3">
                <NutrientInput register={register} label="Selenium (mcg)" name="selenium" />
                <NutrientInput register={register} label="Copper (mg)" name="copper" step="0.01" />
                <NutrientInput register={register} label="Phosphorus (mg)" name="phosphorus" step="1" />
              </div>
              <div className="grid grid-cols-3 gap-3">
                <NutrientInput register={register} label="Manganese (mg)" name="manganese" step="0.01" />
                <NutrientInput register={register} label="Sodium (mg)" name="sodium" step="1" />
                <div />
              </div>
            </CollapsibleContent>
          </Collapsible>

          <Collapsible open={extendedOpen} onOpenChange={(open) => {
            setExtendedOpen(open)
            if (open) {
              setTimeout(() => extendedRef.current?.scrollIntoView({ behavior: scrollBehavior(), block: 'start' }), 100)
            }
          }}>
            <CollapsibleTrigger className="flex min-h-11 w-full items-center gap-2 py-2 text-sm text-muted-foreground transition-colors hover:text-foreground">
              <ChevronDown size={16} className={`transition-transform ${extendedOpen ? 'rotate-180' : ''}`} />
              Macros & Other
            </CollapsibleTrigger>
            <CollapsibleContent ref={extendedRef} className="space-y-3 pt-2">
              <div className="grid grid-cols-2 gap-3">
                <NutrientInput register={register} label="Calories" name="calories" step="1" />
                <NutrientInput register={register} label="Protein (g)" name="protein" />
                <NutrientInput register={register} label="Carbs (g)" name="carbs" />
                <NutrientInput register={register} label="Fat (g)" name="fat" />
              </div>
              <div className="grid grid-cols-3 gap-3">
                <NutrientInput register={register} label="Fiber (g)" name="fiber" />
                <NutrientInput register={register} label="Sugar (g)" name="sugar" />
                <NutrientInput register={register} label="Cholesterol (mg)" name="cholesterol" step="1" />
              </div>
            </CollapsibleContent>
          </Collapsible>
        </>
      ) : (
        <>
          {/* Food: "More Nutrition" = standard label, "Extended" = deep vitamins/minerals */}
          <Collapsible open={moreOpen} onOpenChange={(open) => {
            setMoreOpen(open)
            if (open) {
              setTimeout(() => moreRef.current?.scrollIntoView({ behavior: scrollBehavior(), block: 'start' }), 100)
            }
          }}>
            <CollapsibleTrigger className="flex min-h-11 w-full items-center gap-2 py-2 text-sm text-muted-foreground transition-colors hover:text-foreground">
              <ChevronDown size={16} className={`transition-transform ${moreOpen ? 'rotate-180' : ''}`} />
              More Nutrition
            </CollapsibleTrigger>
            <CollapsibleContent ref={moreRef} className="space-y-3 pt-2">
              <div className="grid grid-cols-3 gap-3">
                <NutrientInput register={register} label="Fiber (g)" name="fiber" />
                <NutrientInput register={register} label="Sugar (g)" name="sugar" />
                <NutrientInput register={register} label="Sodium (mg)" name="sodium" step="1" />
              </div>
              <div className="grid grid-cols-3 gap-3">
                <NutrientInput register={register} label="Sat. Fat (g)" name="saturated_fat" />
                <NutrientInput register={register} label="Trans Fat (g)" name="trans_fat" />
                <NutrientInput register={register} label="Cholesterol (mg)" name="cholesterol" step="1" />
              </div>
              <div className="grid grid-cols-3 gap-3">
                <NutrientInput register={register} label="Potassium (mg)" name="potassium" step="1" />
                <NutrientInput register={register} label="Vitamin D (mcg)" name="vitamin_d" />
                <NutrientInput register={register} label="Calcium (mg)" name="calcium" step="1" />
              </div>
              <div className="grid grid-cols-3 gap-3">
                <NutrientInput register={register} label="Iron (mg)" name="iron" />
                <div />
                <div />
              </div>
            </CollapsibleContent>
          </Collapsible>

          <Collapsible open={extendedOpen} onOpenChange={(open) => {
            setExtendedOpen(open)
            if (open) {
              setTimeout(() => extendedRef.current?.scrollIntoView({ behavior: scrollBehavior(), block: 'start' }), 100)
            }
          }}>
            <CollapsibleTrigger className="flex min-h-11 w-full items-center gap-2 py-2 text-sm text-muted-foreground transition-colors hover:text-foreground">
              <ChevronDown size={16} className={`transition-transform ${extendedOpen ? 'rotate-180' : ''}`} />
              Extended Nutrition
            </CollapsibleTrigger>
            <CollapsibleContent ref={extendedRef} className="space-y-4 pt-2">
              <p className="text-xs font-medium text-muted-foreground uppercase tracking-wider">Vitamins</p>
              <div className="grid grid-cols-3 gap-3">
                <NutrientInput register={register} label="Vitamin A (mcg)" name="vitamin_a" />
                <NutrientInput register={register} label="Vitamin C (mg)" name="vitamin_c" />
                <NutrientInput register={register} label="Vitamin E (mg)" name="vitamin_e" />
              </div>
              <div className="grid grid-cols-3 gap-3">
                <NutrientInput register={register} label="Vitamin K (mcg)" name="vitamin_k" />
                <NutrientInput register={register} label="Thiamin (mg)" name="thiamin" step="0.01" />
                <NutrientInput register={register} label="Riboflavin (mg)" name="riboflavin" step="0.01" />
              </div>
              <div className="grid grid-cols-3 gap-3">
                <NutrientInput register={register} label="Niacin (mg)" name="niacin" />
                <NutrientInput register={register} label="B6 (mg)" name="vitamin_b6" step="0.01" />
                <NutrientInput register={register} label="B12 (mcg)" name="vitamin_b12" step="0.01" />
              </div>
              <div className="grid grid-cols-3 gap-3">
                <NutrientInput register={register} label="Folate (mcg)" name="folate" step="1" />
                <NutrientInput register={register} label="Choline (mg)" name="choline" step="1" />
                <div />
              </div>

              <p className="text-xs font-medium text-muted-foreground uppercase tracking-wider">Minerals</p>
              <div className="grid grid-cols-3 gap-3">
                <NutrientInput register={register} label="Magnesium (mg)" name="magnesium" step="1" />
                <NutrientInput register={register} label="Zinc (mg)" name="zinc" />
                <NutrientInput register={register} label="Selenium (mcg)" name="selenium" />
              </div>
              <div className="grid grid-cols-3 gap-3">
                <NutrientInput register={register} label="Copper (mg)" name="copper" step="0.01" />
                <NutrientInput register={register} label="Phosphorus (mg)" name="phosphorus" step="1" />
                <NutrientInput register={register} label="Manganese (mg)" name="manganese" step="0.01" />
              </div>

              <p className="text-xs font-medium text-muted-foreground uppercase tracking-wider">Other</p>
              <div className="grid grid-cols-3 gap-3">
                <NutrientInput register={register} label="Caffeine (mg)" name="caffeine" step="1" />
                <NutrientInput register={register} label="Mono. Fat (g)" name="monounsaturated_fat" />
                <NutrientInput register={register} label="Poly. Fat (g)" name="polyunsaturated_fat" />
              </div>
            </CollapsibleContent>
          </Collapsible>
        </>
      )}

      {initialBarcode && (
        <div className="space-y-1.5">
          <Label htmlFor="manual-barcode" className="text-muted-foreground">Barcode</Label>
          <Input id="manual-barcode" {...register('barcode')} readOnly className={`${INPUT_CLASS} opacity-60`} />
        </div>
      )}

      <Button
        type="submit"
        disabled={loading}
        className="w-full bg-primary text-primary-foreground hover:bg-primary/90"
      >
        {loading ? 'Creating...' : 'Create & Log'}
      </Button>
    </form>
  )
}
