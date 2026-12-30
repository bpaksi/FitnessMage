import { randomBytes } from 'node:crypto'
import { createClient } from '@supabase/supabase-js'
import { test as base, expect, type Browser, type BrowserContext, type Page } from '@playwright/test'
import { supabaseEnv } from './env'
import { registerSecret } from './secrets'

/** A Wednesday at 12:30 in the browser's timezone, so new entries are "lunch". */
export const NOW = new Date('2026-03-11T12:30:00-04:00')
export const TODAY = '2026-03-11'
/** Must match SCAN_BARCODE in offline-fetch.mjs. */
export const SCAN_BARCODE = '0000000000017'

export interface SyntheticUser {
  id: string
  email: string
  password: string
}

function adminClient() {
  const { url, serviceRoleKey } = supabaseEnv()
  return createClient(url, serviceRoleKey, { auth: { autoRefreshToken: false, persistSession: false } })
}

function check<T extends { error: unknown }>(result: T): T {
  if (result.error) throw result.error
  return result
}

/** Removes everything a previous run of this project created. */
async function deleteSyntheticData(email: string, foodPrefix: string) {
  const admin = adminClient()
  const { data } = check(await admin.auth.admin.listUsers({ perPage: 1000 }))
  const user = data.users.find((u) => u.email === email)
  if (user) {
    // Not cascaded from auth.users, so it has to go first.
    check(await admin.from('pairing_codes').delete().eq('claimed_by', user.id))
    check(await admin.auth.admin.deleteUser(user.id))
  }
  // Foods cached from external sources are shared rows with no owner.
  check(await admin.from('foods').delete().ilike('name', `${foodPrefix}%`))
  // The scanned product is cached by barcode; a leftover would bypass the stub.
  check(await admin.from('foods').delete().eq('barcode', SCAN_BARCODE))
}

/** The entries the app persisted for this user on the fixed test date. */
export async function loggedEntries(userId: string) {
  const { data } = check(
    await adminClient()
      .from('daily_log')
      .select('date, meal_type, servings, calories')
      .eq('user_id', userId)
      .eq('date', TODAY)
      .order('logged_at'),
  )
  return (data ?? []).map((e) => ({ ...e, servings: Number(e.servings), calories: Number(e.calories) }))
}

/** A saved meal logged once at lunch today, removed with the user. */
export async function seedLoggedMeal(userId: string, name: string) {
  const admin = adminClient()
  const meal = check(await admin.from('meals').insert({ user_id: userId, name }).select('id').single()).data!
  check(
    await admin.from('daily_log').insert({
      user_id: userId,
      date: TODAY,
      meal_id: meal.id,
      meal_type: 'lunch',
      servings: 1,
      calories: 301.11,
      protein: 10.01,
      carbs: 50.05,
      fat: 5.55,
      logged_at: '2026-03-11T16:00:00+00:00',
    }),
  )
  const rows = async () =>
    check(
      await admin
        .from('daily_log')
        .select('id, date, meal_id, meal_type, servings, calories, protein, carbs, fat, logged_at')
        .eq('user_id', userId),
    ).data!
  const [entry] = await rows()
  return { entry, rows }
}

/** Fixed clock and no traffic beyond the app itself. */
async function prepare(context: BrowserContext) {
  await context.clock.setFixedTime(NOW)
  await context.route(/^https?:\/\/(?!localhost[:/]|127\.0\.0\.1[:/])/, (route) => route.abort())
}

/** A camera that shows a blank frame and a detector that reads SCAN_BARCODE. */
export async function stubCamera(page: Page) {
  await page.addInitScript((barcode) => {
    Object.defineProperty(navigator, 'mediaDevices', {
      configurable: true,
      value: {
        getUserMedia: async () => {
          const canvas = document.createElement('canvas')
          canvas.width = 640
          canvas.height = 480
          const draw = () => canvas.getContext('2d')!.fillRect(0, 0, canvas.width, canvas.height)
          draw()
          setInterval(draw, 100)
          return canvas.captureStream(10)
        },
      },
    })
    Object.defineProperty(window, 'BarcodeDetector', {
      configurable: true,
      value: class {
        async detect() {
          return [{ rawValue: barcode }]
        }
      },
    })
  }, SCAN_BARCODE)
}

export const test = base.extend<{
  user: SyntheticUser
  /** Opens a second device with its own storage, clock and network guard. */
  openDevice: (kind: 'phone' | 'desktop') => Promise<Page>
}>({
  context: async ({ context }, provide) => {
    await prepare(context)
    await provide(context)
  },

  user: async ({}, provide, testInfo) => {
    const project = testInfo.project.name
    const email = `e2e-${project}@example.test`
    const password = `E2e-${randomBytes(18).toString('base64url')}`
    const foodPrefix = `E2e ${project} `
    registerSecret(email)
    registerSecret(password)

    await deleteSyntheticData(email, foodPrefix)
    const { data } = check(
      await adminClient().auth.admin.createUser({ email, password, email_confirm: true }),
    )
    await provide({ id: data.user!.id, email, password })
    await deleteSyntheticData(email, foodPrefix)
  },

  openDevice: async ({ browser }: { browser: Browser }, provide) => {
    const contexts: BrowserContext[] = []
    await provide(async (kind) => {
      const context = await browser.newContext(
        kind === 'phone'
          ? { viewport: { width: 390, height: 844 }, hasTouch: true, isMobile: true }
          : { viewport: { width: 1280, height: 800 }, hasTouch: false, isMobile: false },
      )
      contexts.push(context)
      await prepare(context)
      return context.newPage()
    })
    for (const context of contexts) await context.close()
  },
})

export { expect }
