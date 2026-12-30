/**
 * The database side of editing, copying and restoring log entries, against the
 * real migrations in PGlite.
 */
import { readFileSync, readdirSync } from 'node:fs'
import { fileURLToPath } from 'node:url'
import { PGlite } from '@electric-sql/pglite'
import { afterAll, beforeAll, beforeEach, afterEach, describe, expect, it } from 'vitest'
import { SUPABASE_STUB } from './supabase-stub'

const migrationsDir = fileURLToPath(new URL('../../../supabase/migrations', import.meta.url))
const SNAPSHOT = '20261231000200_log_original_nutrition.sql'

const USER = '00000000-0000-4000-8000-00000000000a'
const FOOD = '10000000-0000-4000-8000-00000000000a'
const MEAL = '20000000-0000-4000-8000-00000000000a'
const OLD_ENTRY = '30000000-0000-4000-8000-000000000001'

let db: PGlite

const insert = (values: string) =>
  db.query<Record<string, string>>(
    `INSERT INTO daily_log (user_id, date, food_id, meal_id, servings, calories, protein, carbs, fat)
     VALUES ${values} RETURNING *`,
  )

const count = async (table: string) =>
  Number((await db.query<{ n: string }>(`SELECT count(*) AS n FROM ${table}`)).rows[0].n)

beforeAll(async () => {
  db = new PGlite()
  await db.exec(SUPABASE_STUB)

  const files = readdirSync(migrationsDir).filter((f) => f.endsWith('.sql')).sort()
  const apply = (file: string) => db.exec(readFileSync(`${migrationsDir}/${file}`, 'utf8'))
  for (const file of files.filter((f) => f < SNAPSHOT)) await apply(file)

  await db.query('INSERT INTO auth.users (id) VALUES ($1)', [USER])
  await db.query(`INSERT INTO foods (id, name, user_id, calories) VALUES ($1, 'Oats', $2, 150)`, [FOOD, USER])
  await db.query(`INSERT INTO meals (id, user_id, name) VALUES ($1, $2, 'Bowl')`, [MEAL, USER])
  await db.query('INSERT INTO meal_foods (meal_id, food_id, servings) VALUES ($1, $2, 2)', [MEAL, FOOD])
  await db.query(
    `INSERT INTO daily_log (id, user_id, date, meal_id, servings, calories, protein, carbs, fat)
     VALUES ($1, $2, '2026-03-10', $3, 1, 300, 10, 50, 5)`,
    [OLD_ENTRY, USER, MEAL],
  )

  for (const file of files.filter((f) => f >= SNAPSHOT)) await apply(file)
}, 60_000)

afterAll(async () => {
  await db?.close()
})

beforeEach(() => db.exec('BEGIN'))
afterEach(() => db.exec('ROLLBACK'))

describe('original nutrition snapshot', () => {
  it('is taken from a new entry and survives later updates', async () => {
    const { rows } = await insert(`('${USER}', '2026-03-11', '${FOOD}', NULL, 1, 150, 5, 27, 2.5)`)
    const updated = await db.query<Record<string, string>>(
      'UPDATE daily_log SET servings = 1.5, calories = 225, base_calories = 999 WHERE id = $1 RETURNING *',
      [rows[0].id],
    )
    expect(Number(updated.rows[0].base_servings)).toBe(1)
    expect(Number(updated.rows[0].base_calories)).toBe(150)
  })

  it('is kept when a restored entry brings its own', async () => {
    const { rows } = await db.query<Record<string, string>>(
      `INSERT INTO daily_log (user_id, date, meal_id, servings, calories, base_servings, base_calories)
       VALUES ($1, '2026-03-11', $2, 1.5, 450, 1, 300) RETURNING *`,
      [USER, MEAL],
    )
    expect(Number(rows[0].base_servings)).toBe(1)
    expect(Number(rows[0].base_calories)).toBe(300)
  })

  it('is taken from an older entry the first time it changes', async () => {
    const before = await db.query<Record<string, unknown>>('SELECT base_calories FROM daily_log WHERE id = $1', [OLD_ENTRY])
    expect(before.rows[0].base_calories).toBeNull()

    const { rows } = await db.query<Record<string, string>>(
      'UPDATE daily_log SET servings = 2, calories = 600 WHERE id = $1 RETURNING *',
      [OLD_ENTRY],
    )
    expect(Number(rows[0].base_servings)).toBe(1)
    expect(Number(rows[0].base_calories)).toBe(300)
  })
})

describe('copying a mixed group', () => {
  it('writes every entry or none', async () => {
    const missing = '10000000-0000-4000-8000-0000000000ff'
    await db.exec('SAVEPOINT copy')
    await expect(
      insert(`('${USER}', '2026-03-12', '${FOOD}', NULL, 1, 150, 5, 27, 2.5),
              ('${USER}', '2026-03-12', NULL, '${MEAL}', 1, 300, 10, 50, 5),
              ('${USER}', '2026-03-12', '${missing}', NULL, 1, 1, 1, 1, 1)`),
    ).rejects.toMatchObject({ code: '23503' })
    await db.exec('ROLLBACK TO SAVEPOINT copy')
    expect(await count('daily_log')).toBe(1)
  })
})

describe('deleting a saved meal', () => {
  it('is refused for a logged meal and keeps its ingredients and history', async () => {
    await db.exec('SAVEPOINT remove')
    await expect(db.query('DELETE FROM meals WHERE id = $1', [MEAL])).rejects.toMatchObject({ code: '23514' })
    await db.exec('ROLLBACK TO SAVEPOINT remove')
    expect(await count('meal_foods')).toBe(1)
    expect(await count('daily_log')).toBe(1)
  })

  it('removes an unlogged meal with its ingredients', async () => {
    await db.query('DELETE FROM daily_log')
    await db.query('DELETE FROM meals WHERE id = $1', [MEAL])
    expect(await count('meal_foods')).toBe(0)
  })
})
