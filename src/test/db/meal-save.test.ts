/**
 * `save_meal` against the real migrations in PGlite: a save commits as a whole
 * or not at all, under the caller's row-level security.
 */
import { readFileSync, readdirSync } from 'node:fs'
import { PGlite } from '@electric-sql/pglite'
import { afterAll, beforeAll, beforeEach, describe, expect, it } from 'vitest'
import { SUPABASE_STUB, migrationsDir } from './supabase-stub'

const ALICE = '00000000-0000-4000-8000-00000000000a'
const BOB = '00000000-0000-4000-8000-00000000000b'
const OATS = '10000000-0000-4000-8000-000000000001'
const MILK = '10000000-0000-4000-8000-000000000002'
const EGG = '10000000-0000-4000-8000-000000000003'
const BOB_FOOD = '10000000-0000-4000-8000-00000000000b'
const NO_FOOD = '10000000-0000-4000-8000-0000000000ff'
const MEAL = '20000000-0000-4000-8000-000000000001'

type Ingredient = { food_id: string; servings: number | null }

let db: PGlite

beforeAll(async () => {
  db = new PGlite()
  await db.exec(SUPABASE_STUB)
  for (const file of readdirSync(migrationsDir).filter((f) => f.endsWith('.sql')).sort()) {
    await db.exec(readFileSync(`${migrationsDir}/${file}`, 'utf8'))
  }
  await db.query('INSERT INTO auth.users (id) VALUES ($1), ($2)', [ALICE, BOB])
  await db.query(
    `INSERT INTO foods (id, name, user_id) VALUES
      ($1, 'Oats', NULL), ($2, 'Milk', $4), ($3, 'Egg', $4), ($5, 'Bob Stew', $6)`,
    [OATS, MILK, EGG, ALICE, BOB_FOOD, BOB],
  )
}, 60_000)

afterAll(async () => {
  await db?.close()
})

beforeEach(async () => {
  await db.query('DELETE FROM meals')
})

/** Call `save_meal` as PostgREST would: one statement, as the signed-in user. */
async function save(
  user: string,
  meal: { id?: string; isNew?: boolean; name?: string; yields?: number; foods: Ingredient[] },
) {
  await db.query(`SELECT set_config('request.jwt.claim.sub', $1, false)`, [user])
  await db.exec('SET ROLE authenticated')
  try {
    const result = await db.query<{ id: string }>('SELECT save_meal($1, $2, $3, $4, $5) AS id', [
      meal.name ?? 'Porridge',
      meal.yields ?? 2,
      JSON.stringify(meal.foods),
      meal.id ?? MEAL,
      meal.isNew ?? false,
    ])
    return result.rows[0].id
  } finally {
    await db.exec('RESET ROLE')
  }
}

/** Every stored meal with its owner, yield and ingredients, bypassing RLS. */
async function stored() {
  const { rows } = await db.query(
    `SELECT m.id, m.user_id, m.name, m.total_servings::float AS yields,
       coalesce(json_agg(json_build_object('food_id', f.food_id, 'servings', f.servings)
         ORDER BY f.food_id) FILTER (WHERE f.id IS NOT NULL), '[]') AS foods
     FROM meals m LEFT JOIN meal_foods f ON f.meal_id = m.id
     GROUP BY m.id ORDER BY m.id`,
  )
  return rows
}

const before: Ingredient[] = [
  { food_id: OATS, servings: 1 },
  { food_id: MILK, servings: 0.5 },
]
const after: Ingredient[] = [
  { food_id: OATS, servings: 3 },
  { food_id: EGG, servings: 2 },
]

const create = () => save(ALICE, { isNew: true, foods: before })

describe('creating', () => {
  it('stores the name, yield and ingredients together, owned by the caller', async () => {
    expect(await create()).toBe(MEAL)
    expect(await stored()).toEqual([
      { id: MEAL, user_id: ALICE, name: 'Porridge', yields: 2, foods: before },
    ])
  })

  it('leaves no meal behind when an ingredient is missing', async () => {
    await expect(
      save(ALICE, { isNew: true, foods: [...before, { food_id: NO_FOOD, servings: 1 }] }),
    ).rejects.toThrow(/ingredient not found/)
    expect(await stored()).toEqual([])
  })

  it('does not add a second meal when a save is repeated', async () => {
    await create()
    await create()
    expect(await stored()).toHaveLength(1)
    expect((await stored())[0]).toMatchObject({ foods: before })
  })

  it('cannot take over another user’s meal id', async () => {
    await create()
    const unchanged = await stored()
    await expect(
      save(BOB, { isNew: true, foods: [{ food_id: BOB_FOOD, servings: 1 }] }),
    ).rejects.toThrow()
    expect(await stored()).toEqual(unchanged)
  })
})

describe('updating', () => {
  it('commits the name, yield, added, changed and removed ingredients together', async () => {
    await create()
    await save(ALICE, { name: 'Omelette', yields: 4, foods: after })
    expect(await stored()).toEqual([
      { id: MEAL, user_id: ALICE, name: 'Omelette', yields: 4, foods: after },
    ])
  })

  it.each([
    ['a missing ingredient', { foods: [{ food_id: NO_FOOD, servings: 1 }] }, /ingredient not found/],
    ['another user’s food', { foods: [{ food_id: BOB_FOOD, servings: 1 }] }, /ingredient not found/],
    ['zero servings', { foods: [{ food_id: EGG, servings: 0 }] }, /servings must be positive/],
    ['missing servings', { foods: [{ food_id: EGG, servings: null }] }, /servings must be positive/],
    ['a zero yield', { yields: 0, foods: after }, /total servings/],
    ['a blank name', { name: '  ', foods: after }, /name is required/],
  ])('rolls everything back for %s', async (_label, change, message) => {
    await create()
    const unchanged = await stored()
    await expect(
      save(ALICE, { name: 'Changed', ...change, foods: [...after, ...change.foods] }),
    ).rejects.toThrow(message)
    expect(await stored()).toEqual(unchanged)
  })

  it('rolls back an error raised mid-write, and a retry succeeds', async () => {
    await create()
    const unchanged = await stored()
    // Fails on the second new ingredient: after the meal row, the delete and one insert
    await db.exec(`
      CREATE FUNCTION fail_on_egg() RETURNS TRIGGER LANGUAGE plpgsql AS
        $$ BEGIN RAISE EXCEPTION 'injected failure'; END $$;
      CREATE TRIGGER fail_on_egg BEFORE INSERT ON meal_foods
        FOR EACH ROW WHEN (NEW.food_id = '${EGG}') EXECUTE FUNCTION fail_on_egg();
    `)
    try {
      await expect(save(ALICE, { name: 'Omelette', yields: 4, foods: after })).rejects.toThrow(
        'injected failure',
      )
      expect(await stored()).toEqual(unchanged)
    } finally {
      await db.exec('DROP TRIGGER fail_on_egg ON meal_foods; DROP FUNCTION fail_on_egg()')
    }

    await save(ALICE, { name: 'Omelette', yields: 4, foods: after })
    expect(await stored()).toMatchObject([{ name: 'Omelette', yields: 4, foods: after }])
  })

  it.each([
    ['another user’s meal', BOB, MEAL],
    ['a meal that does not exist', ALICE, '20000000-0000-4000-8000-0000000000ff'],
  ])('refuses %s', async (_label, user, id) => {
    await create()
    const unchanged = await stored()
    await expect(save(user, { id, foods: [] })).rejects.toThrow(/meal not found/)
    expect(await stored()).toEqual(unchanged)
  })
})

it.each(['Infinity', 'NaN'])('rejects %s as a yield or a serving count', async (value) => {
  await expect(
    save(ALICE, { isNew: true, yields: value as unknown as number, foods: before }),
  ).rejects.toThrow(/total servings/)
  await expect(
    save(ALICE, { isNew: true, foods: [{ food_id: OATS, servings: value as unknown as number }] }),
  ).rejects.toThrow(/servings must be positive/)
  expect(await stored()).toEqual([])
})

it('picks an id for a new meal that arrives without one', async () => {
  await db.query(`SELECT set_config('request.jwt.claim.sub', $1, false)`, [ALICE])
  await db.exec('SET ROLE authenticated')
  try {
    const { rows } = await db.query<{ id: string }>(
      `SELECT save_meal('Toast', 1, '[]', NULL, true) AS id`,
    )
    expect(rows[0].id).toMatch(/^[0-9a-f-]{36}$/)
  } finally {
    await db.exec('RESET ROLE')
  }
})

it('cannot be called anonymously', async () => {
  await db.exec('SET ROLE anon')
  try {
    await expect(db.query(`SELECT save_meal('x', 1, '[]')`)).rejects.toThrow(/permission denied/)
  } finally {
    await db.exec('RESET ROLE')
  }
})
