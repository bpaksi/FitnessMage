import { z } from 'zod'
import { MAX_NAME, MAX_NUTRIENT, foodIdSchema } from '@/lib/foods/schema'

export const MAX_INGREDIENTS = 200

const servings = z.number().positive().max(MAX_NUTRIENT)

const mealFields = {
  name: z.string().trim().min(1, 'Meal name is required').max(MAX_NAME),
  total_servings: servings,
  foods: z
    .array(z.strictObject({ food_id: foodIdSchema, servings }))
    .max(MAX_INGREDIENTS),
}

/** `PUT /api/meals/[id]` — the whole meal; ingredients not listed are removed. */
export const updateMealSchema = z.strictObject(mealFields)

/** `POST /api/meals` — the client may choose the id so that a retry is safe. */
export const createMealSchema = z.strictObject({ id: z.guid().optional(), ...mealFields })
