import { z } from 'zod'

/**
 * Explicit allow-lists for food input. Every schema is strict, so ownership and
 * bookkeeping columns (`user_id`, `id`, `source`, `contribution_*`, …) are
 * rejected instead of being written.
 */

/** Upper bound for any single nutrient value; rejects garbage, not real labels. */
export const MAX_NUTRIENT = 1_000_000
export const MAX_NAME = 500
export const MAX_SERVING_SIZE = 200
export const MAX_BARCODE = 64

export const MACRO_FIELDS = ['calories', 'protein', 'carbs', 'fat'] as const

export const MICRO_FIELDS = [
  'fiber', 'sugar', 'sodium', 'saturated_fat', 'trans_fat', 'cholesterol',
  'potassium', 'vitamin_d', 'calcium', 'iron', 'vitamin_a', 'vitamin_c',
  'vitamin_e', 'vitamin_k', 'thiamin', 'riboflavin', 'niacin', 'vitamin_b6',
  'folate', 'vitamin_b12', 'choline', 'retinol', 'magnesium', 'phosphorus',
  'zinc', 'copper', 'selenium', 'manganese', 'monounsaturated_fat',
  'polyunsaturated_fat', 'caffeine', 'alcohol', 'water_content',
] as const

type MicroField = (typeof MICRO_FIELDS)[number]

const nutrient = z.number().min(0).max(MAX_NUTRIENT)

const micros = Object.fromEntries(
  MICRO_FIELDS.map((field) => [field, nutrient.nullable().optional()]),
) as Record<MicroField, z.ZodOptional<z.ZodNullable<z.ZodNumber>>>

const name = z.string().trim().min(1).max(MAX_NAME)
const servingSize = z.string().trim().min(1).max(MAX_SERVING_SIZE)
/** Optional text where an empty string means "none". */
const optionalText = (max: number) =>
  z.string().trim().max(max).nullable().transform((v) => v || null).optional()

const editableFields = {
  brand: optionalText(MAX_NAME),
  barcode: optionalText(MAX_BARCODE),
  serving_size_grams: nutrient.nullable().optional(),
  category: z.enum(['food', 'supplement']).optional(),
  ...micros,
}

/** `POST /api/foods` — a null or omitted macro is stored as 0. */
export const createFoodSchema = z.strictObject({
  name,
  serving_size: servingSize,
  calories: nutrient.nullable().optional(),
  protein: nutrient.nullable().optional(),
  carbs: nutrient.nullable().optional(),
  fat: nutrient.nullable().optional(),
  ...editableFields,
})

/** `PUT /api/foods/[id]` — only the fields sent are changed. */
export const updateFoodSchema = z
  .strictObject({
    name: name.optional(),
    serving_size: servingSize.optional(),
    calories: nutrient.optional(),
    protein: nutrient.optional(),
    carbs: nutrient.optional(),
    fat: nutrient.optional(),
    ...editableFields,
  })
  .refine((v) => Object.values(v).some((x) => x !== undefined), 'No fields to update')

/** A provider-sourced food as the server is willing to put in the shared catalog. */
export const catalogFoodSchema = z.strictObject({
  name,
  serving_size: servingSize,
  calories: nutrient,
  protein: nutrient,
  carbs: nutrient,
  fat: nutrient,
  ...editableFields,
  source: z.enum(['openfoodfacts', 'usda', 'dsld']),
})

export type CatalogFood = z.infer<typeof catalogFoodSchema>

/**
 * `POST /api/foods/barcode` — the client echoes a preview back. Only the signed
 * `catalog_token` is used for the write; the other keys are tolerated because
 * they are part of the preview, and ownership may only be empty.
 */
export const savePreviewSchema = z.strictObject({
  ...createFoodSchema.shape,
  source: z.enum(['openfoodfacts', 'usda', 'dsld']),
  id: z.literal('').optional(),
  user_id: z.null().optional(),
  created_at: z.string().optional(),
  updated_at: z.string().optional(),
  catalog_token: z.string().min(1).max(20_000),
})

export const foodIdSchema = z.guid()
export const foodRefSchema = z.strictObject({ food_id: foodIdSchema })

/** Anything a user could have saved, for looking up their own foods. */
export const savedBarcodeSchema = z.string().trim().min(1).max(MAX_BARCODE)
/** Retail codes: the only form sent to external providers (it goes into a URL). */
export const barcodeSchema = z.string().trim().regex(/^\d{6,14}$/, 'Barcode must be 6 to 14 digits')
export const dsldIdSchema = z.string().regex(/^\d{1,12}$/, 'Invalid supplement id')
export const searchTermSchema = z
  .string()
  .trim()
  .max(100, 'Search is limited to 100 characters')
  .refine((v) => !v.includes('\0'), 'Search contains an invalid character')

/** First validation problem as a readable message. */
export function validationMessage(err: z.ZodError): string {
  const issue = err.issues[0]
  if (issue.code === 'unrecognized_keys') return `Unsupported field: ${issue.keys.join(', ')}`
  const path = issue.path.join('.')
  return path ? `Invalid ${path}: ${issue.message}` : issue.message
}

/**
 * Coerce messy provider data into something `catalogFoodSchema` accepts, so a
 * junk value from a third party drops that value instead of blocking the food.
 */
export function toCatalogFood(raw: Record<string, unknown>): CatalogFood | null {
  const num = (v: unknown) =>
    typeof v === 'number' && Number.isFinite(v) && v >= 0 && v <= MAX_NUTRIENT ? v : null
  const text = (v: unknown, max: number) =>
    typeof v === 'string' ? v.trim().slice(0, max).trim() || null : null

  const candidate: Record<string, unknown> = {
    name: text(raw.name, MAX_NAME) ?? 'Unknown Product',
    brand: text(raw.brand, MAX_NAME),
    barcode: text(raw.barcode, MAX_BARCODE),
    serving_size: text(raw.serving_size, MAX_SERVING_SIZE) ?? '1 serving',
    serving_size_grams: num(raw.serving_size_grams),
    category: raw.category === 'supplement' ? 'supplement' : 'food',
    source: raw.source,
  }
  for (const field of MACRO_FIELDS) candidate[field] = num(raw[field]) ?? 0
  for (const field of MICRO_FIELDS) candidate[field] = num(raw[field])

  const parsed = catalogFoodSchema.safeParse(candidate)
  return parsed.success ? parsed.data : null
}

/** All macros are 0 and every micronutrient is null — the source had nothing. */
export function isFoodDataEmpty(food: object): boolean {
  const record = food as Record<string, unknown>
  if (MACRO_FIELDS.some((f) => record[f] !== 0)) return false
  return MICRO_FIELDS.every((f) => record[f] == null)
}
