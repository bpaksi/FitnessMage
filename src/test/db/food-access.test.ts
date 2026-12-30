/**
 * Applies the real migrations to an in-process Postgres (PGlite) and checks the
 * food access matrix under each database role, so RLS is tested, not mocked.
 */
import { readFileSync, readdirSync } from 'node:fs'
import { PGlite } from '@electric-sql/pglite'
import { afterAll, beforeAll, describe, expect, it } from 'vitest'
import { SUPABASE_STUB, migrationsDir } from './supabase-stub'

const OWNERSHIP = '20261230000000_food_catalog_ownership.sql'

const ALICE = '00000000-0000-4000-8000-00000000000a'
const BOB = '00000000-0000-4000-8000-00000000000b'
const SHARED = '10000000-0000-4000-8000-000000000001'
const ALICE_FOOD = '10000000-0000-4000-8000-00000000000a'
const BOB_FOOD = '10000000-0000-4000-8000-00000000000b'

let db: PGlite
let beforeMigration: unknown[]
let afterMigration: unknown[]

const snapshot = async () =>
  (await db.query('SELECT * FROM foods ORDER BY id')).rows

type Actor = 'anon' | 'service_role' | { user: string }

/** Run one statement as the given role, rolled back afterwards. */
async function run(actor: Actor, sql: string, params: unknown[] = []) {
  await db.exec('BEGIN')
  try {
    const role = typeof actor === 'string' ? actor : 'authenticated'
    const sub = typeof actor === 'string' ? '' : actor.user
    await db.query(`SELECT set_config('request.jwt.claim.sub', $1, true)`, [sub])
    await db.exec(`SET LOCAL ROLE ${role}`)
    return await db.query<Record<string, unknown>>(sql, params)
  } finally {
    await db.exec('ROLLBACK')
  }
}

const ids = async (actor: Actor) =>
  (await run(actor, 'SELECT id FROM foods WHERE id = ANY($1) ORDER BY id', [[SHARED, ALICE_FOOD, BOB_FOOD]]))
    .rows.map((r) => r.id)

const search = async (actor: Actor, term: string) =>
  (await run(actor, 'SELECT name FROM search_foods($1)', [term])).rows.map((r) => r.name)

beforeAll(async () => {
  db = new PGlite()
  await db.exec(SUPABASE_STUB)

  const files = readdirSync(migrationsDir).filter((f) => f.endsWith('.sql')).sort()
  const apply = (file: string) => db.exec(readFileSync(`${migrationsDir}/${file}`, 'utf8'))

  for (const file of files.filter((f) => f < OWNERSHIP)) await apply(file)

  // Existing data, written before the ownership migration
  await db.query('INSERT INTO auth.users (id) VALUES ($1), ($2)', [ALICE, BOB])
  await db.query(
    `INSERT INTO foods (id, name, brand, barcode, user_id, source, calories, serving_size) VALUES
      ($1, 'Shared Oats', 'Catalog', '111111111111', NULL, 'usda', 150, '40g'),
      ($2, 'Alice Soup', NULL, '222222222222', $4, 'manual', 90, '1 cup'),
      ($3, 'Bob Stew', NULL, NULL, $5, 'manual', 200, '1 bowl')`,
    [SHARED, ALICE_FOOD, BOB_FOOD, ALICE, BOB],
  )
  await db.query(
    `INSERT INTO food_serving_units (food_id, label, grams) VALUES ($1, 'cup', 80), ($2, 'bowl', 300)`,
    [SHARED, ALICE_FOOD],
  )
  beforeMigration = await snapshot()

  for (const file of files.filter((f) => f >= OWNERSHIP)) await apply(file)
  afterMigration = await snapshot()
}, 60_000)

afterAll(async () => {
  await db?.close()
})

describe('migration', () => {
  it('leaves every existing food row unchanged', () => {
    expect(beforeMigration.length).toBeGreaterThanOrEqual(3)
    expect(afterMigration).toEqual(beforeMigration)
  })
})

describe('reading foods', () => {
  it('shows each user their own foods plus the shared catalog', async () => {
    expect(await ids({ user: ALICE })).toEqual([SHARED, ALICE_FOOD])
    expect(await ids({ user: BOB })).toEqual([SHARED, BOB_FOOD])
  })

  it('shows anonymous callers the shared catalog only', async () => {
    expect(await ids('anon')).toEqual([SHARED])
  })

  it('applies the same visibility to serving units', async () => {
    const labels = async (actor: Actor) =>
      (await run(actor, 'SELECT label FROM food_serving_units ORDER BY label')).rows.map((r) => r.label)
    expect(await labels({ user: ALICE })).toEqual(['bowl', 'cup'])
    expect(await labels({ user: BOB })).toEqual(['cup'])
    expect(await labels('anon')).toEqual(['cup'])
  })
})

describe('writing foods', () => {
  const insert = 'INSERT INTO foods (name, user_id) VALUES ($1, $2) RETURNING id'
  const update = 'UPDATE foods SET calories = 1 WHERE id = $1 RETURNING id'
  const remove = 'DELETE FROM foods WHERE id = $1 RETURNING id'

  it('lets an owner create, update and delete their own food', async () => {
    const alice = { user: ALICE }
    expect((await run(alice, insert, ['Mine', ALICE])).rows).toHaveLength(1)
    expect((await run(alice, update, [ALICE_FOOD])).rows).toHaveLength(1)
    expect((await run(alice, remove, [ALICE_FOOD])).rows).toHaveLength(1)
  })

  it.each([
    ['another user', BOB_FOOD],
    ['the shared catalog', SHARED],
  ])('does not let a user update or delete food of %s', async (_label, id) => {
    expect((await run({ user: ALICE }, update, [id])).rows).toHaveLength(0)
    expect((await run({ user: ALICE }, remove, [id])).rows).toHaveLength(0)
  })

  it.each([
    ['another user', BOB],
    ['the shared catalog', null],
  ])('does not let a user create food owned by %s', async (_label, owner) => {
    // No RETURNING: the SELECT policy would refuse that and hide a weak INSERT policy
    const bare = 'INSERT INTO foods (name, user_id) VALUES ($1, $2)'
    await expect(run({ user: ALICE }, bare, ['Forged', owner])).rejects.toThrow(/row-level security/)
  })

  it.each([
    ['another user', BOB],
    ['the shared catalog', null],
  ])('does not let an owner hand their food to %s', async (_label, owner) => {
    await expect(
      run({ user: ALICE }, 'UPDATE foods SET user_id = $1 WHERE id = $2', [owner, ALICE_FOOD]),
    ).rejects.toThrow(/row-level security/)
  })

  it('gives anonymous callers no write access', async () => {
    await expect(run('anon', insert, ['Anon', null])).rejects.toThrow(/row-level security/)
    expect((await run('anon', update, [SHARED])).rows).toHaveLength(0)
    expect((await run('anon', remove, [SHARED])).rows).toHaveLength(0)
  })

  it('lets the service role write the shared catalog', async () => {
    expect((await run('service_role', insert, ['New catalog food', null])).rows).toHaveLength(1)
    expect((await run('service_role', update, [SHARED])).rows).toHaveLength(1)
  })

  it('restricts serving unit writes to the food owner', async () => {
    const add = `INSERT INTO food_serving_units (food_id, label, grams) VALUES ($1, 'x', 1) RETURNING id`
    expect((await run({ user: ALICE }, add, [ALICE_FOOD])).rows).toHaveLength(1)
    for (const [actor, id] of [
      [{ user: BOB }, ALICE_FOOD],
      [{ user: ALICE }, SHARED],
      ['anon', SHARED],
    ] as const) {
      await expect(run(actor, add, [id])).rejects.toThrow(/row-level security/)
    }
    expect((await run({ user: BOB }, 'UPDATE food_serving_units SET grams = 1 RETURNING id')).rows).toHaveLength(0)
  })
})

describe('references to foods', () => {
  const log = `INSERT INTO daily_log (user_id, date, food_id) VALUES ($1, '2026-01-01', $2)`
  const favorite = 'INSERT INTO food_favorites (user_id, food_id) VALUES ($1, $2)'

  it('allows a user’s own and catalog foods', async () => {
    for (const food of [ALICE_FOOD, SHARED]) {
      await run({ user: ALICE }, log, [ALICE, food])
      await run({ user: ALICE }, favorite, [ALICE, food])
    }
  })

  it('refuses another user’s food in a log, favorite or meal', async () => {
    const bob = { user: BOB }
    await expect(run(bob, log, [BOB, ALICE_FOOD])).rejects.toThrow(/row-level security/)
    await expect(run(bob, favorite, [BOB, ALICE_FOOD])).rejects.toThrow(/row-level security/)

    const meal = '20000000-0000-4000-8000-00000000000b'
    await db.query(`INSERT INTO meals (id, user_id, name) VALUES ($1, $2, 'Bob meal')`, [meal, BOB])
    const add = 'INSERT INTO meal_foods (meal_id, food_id) VALUES ($1, $2)'
    await run(bob, add, [meal, BOB_FOOD])
    await expect(run(bob, add, [meal, ALICE_FOOD])).rejects.toThrow(/row-level security/)
  })

  it('refuses a log entry that points at another user’s saved meal', async () => {
    const meal = '20000000-0000-4000-8000-00000000000f'
    await db.query(`INSERT INTO meals (id, user_id, name) VALUES ($1, $2, 'Bob meal 3')`, [meal, BOB])
    const logMeal = `INSERT INTO daily_log (user_id, date, meal_id) VALUES ($1, '2026-01-03', $2)`

    await run({ user: BOB }, logMeal, [BOB, meal])
    await expect(run({ user: ALICE }, logMeal, [ALICE, meal])).rejects.toThrow(/row-level security/)

    await db.query(`INSERT INTO daily_log (user_id, date, food_id) VALUES ($1, '2026-01-04', $2)`, [ALICE, SHARED])
    await expect(
      run({ user: ALICE }, `UPDATE daily_log SET food_id = NULL, meal_id = $1 WHERE user_id = $2 AND date = '2026-01-04'`, [meal, ALICE]),
    ).rejects.toThrow(/row-level security/)
  })

  it('refuses re-pointing an existing row at another user’s food', async () => {
    const meal = '20000000-0000-4000-8000-00000000000c'
    await db.query(`INSERT INTO meals (id, user_id, name) VALUES ($1, $2, 'Bob meal 2')`, [meal, BOB])
    await db.query('INSERT INTO meal_foods (meal_id, food_id) VALUES ($1, $2)', [meal, BOB_FOOD])
    await db.query(`INSERT INTO daily_log (user_id, date, food_id) VALUES ($1, '2026-01-02', $2)`, [BOB, BOB_FOOD])
    await db.query('INSERT INTO food_favorites (user_id, food_id) VALUES ($1, $2)', [BOB, BOB_FOOD])

    for (const table of ['meal_foods', 'daily_log', 'food_favorites']) {
      await expect(
        run({ user: BOB }, `UPDATE ${table} SET food_id = $1 WHERE food_id = $2`, [ALICE_FOOD, BOB_FOOD]),
      ).rejects.toThrow(/row-level security/)
    }
  })
})

describe('deleting a food that a saved meal uses', () => {
  const USER = '00000000-0000-4000-8000-00000000000c'
  const FOOD = '10000000-0000-4000-8000-00000000000c'
  const MEAL = '20000000-0000-4000-8000-00000000000d'

  beforeAll(async () => {
    await db.query('INSERT INTO auth.users (id) VALUES ($1)', [USER])
    await db.query(`INSERT INTO foods (id, name, user_id) VALUES ($1, 'Carol rice', $2)`, [FOOD, USER])
    await db.query(`INSERT INTO meals (id, user_id, name) VALUES ($1, $2, 'Carol bowl')`, [MEAL, USER])
    await db.query('INSERT INTO meal_foods (meal_id, food_id) VALUES ($1, $2)', [MEAL, FOOD])
  })

  it('is refused by the database, even without the API', async () => {
    await expect(run({ user: USER }, 'DELETE FROM foods WHERE id = $1', [FOOD])).rejects.toThrow(
      /used in a saved meal/,
    )
  })

  it('does not stop the account from being deleted, even with an older cross-account reference', async () => {
    // Written before the ownership migration could refuse it
    const meal = '20000000-0000-4000-8000-00000000000e'
    await db.query(`INSERT INTO meals (id, user_id, name) VALUES ($1, $2, 'Old meal')`, [meal, BOB])
    await db.query('INSERT INTO meal_foods (meal_id, food_id) VALUES ($1, $2)', [meal, FOOD])

    await db.query('DELETE FROM auth.users WHERE id = $1', [USER])
    expect((await db.query('SELECT 1 FROM foods WHERE id = $1', [FOOD])).rows).toHaveLength(0)
  })
})

describe('barcode uniqueness', () => {
  const insert = 'INSERT INTO foods (name, barcode, user_id) VALUES ($1, $2, $3) RETURNING id'

  it('lets a user keep their own food for a barcode the catalog or another user has', async () => {
    expect((await run({ user: BOB }, insert, ['My oats', '111111111111', BOB])).rows).toHaveLength(1)
    expect((await run({ user: BOB }, insert, ['My soup', '222222222222', BOB])).rows).toHaveLength(1)
  })

  it('still allows one row per owner and one in the catalog', async () => {
    await expect(
      run({ user: ALICE }, insert, ['Again', '222222222222', ALICE]),
    ).rejects.toThrow(/foods_owner_barcode_key/)
    await expect(
      run('service_role', insert, ['Again', '111111111111', null]),
    ).rejects.toThrow(/foods_shared_barcode_key/)
  })
})

describe('search_foods', () => {
  const names = [
    'Salt, Sea',
    'Say "Cheese" Crackers',
    '100% Juice',
    'Yogurt (Plain)',
    'Dr. Pepper',
    'Half_and_Half',
    'Back\\slash Bar',
    'Star * Snack',
    "Ben's Mix",
  ]

  beforeAll(async () => {
    for (const name of names) {
      await db.query(`INSERT INTO foods (name, user_id, source) VALUES ($1, $2, 'manual')`, [name, ALICE])
    }
  })

  it.each([
    [', Se', ['Salt, Sea']],
    ['"Cheese"', ['Say "Cheese" Crackers']],
    ['0%', ['100% Juice']],
    ['(Plain)', ['Yogurt (Plain)']],
    ['r. P', ['Dr. Pepper']],
    ['f_a', ['Half_and_Half']],
    ['k\\s', ['Back\\slash Bar']],
    [' * ', ['Star * Snack']],
    ["n's", ["Ben's Mix"]],
    ['%%', []],
    ['__', []],
    ['x,name.ilike.%', []],
    ['),user_id.not.is.null', []],
    ["'; DROP TABLE foods; --", []],
  ])('treats %j as literal text', async (term, expected) => {
    expect(await search({ user: ALICE }, term)).toEqual(expected)
  })

  it('matches brands case-insensitively', async () => {
    expect(await search({ user: ALICE }, 'CATALOG')).toEqual(['Shared Oats'])
  })

  it('never returns another user’s food', async () => {
    expect(await search({ user: BOB }, 'Alice Soup')).toEqual([])
    expect(await search('anon', 'Juice')).toEqual([])
  })
})
