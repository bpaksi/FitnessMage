import type { Locator, Page } from '@playwright/test'
import { expect, loggedEntries, seedLoggedMeal, stubCamera, test, TODAY } from './support/fixtures'
import { pairPhone, signIn, signOut } from './support/journeys'

/** A real touch swipe: the row's actions are only reachable this way. */
async function swipeLeft(page: Page, row: Locator) {
  const box = (await row.boundingBox())!
  const y = box.y + box.height / 2
  const from = box.x + box.width - 20
  const cdp = await page.context().newCDPSession(page)
  const touch = (type: 'touchStart' | 'touchMove' | 'touchEnd', x?: number) =>
    cdp.send('Input.dispatchTouchEvent', {
      type,
      touchPoints: x === undefined ? [] : [{ x, y }],
    })

  await touch('touchStart', from)
  for (let step = 1; step <= 8; step++) await touch('touchMove', from - step * 30)
  await touch('touchEnd')
  await cdp.detach()
}

/** Meal groups start collapsed when they mount without entries. */
async function openLunch(page: Page) {
  const lunch = page.getByRole('button', { name: /^Lunch/ })
  await expect(lunch).toContainText('cal')
  if ((await lunch.getAttribute('aria-expanded')) === 'false') await lunch.click()
}

test('pair the phone, add foods, change servings and reload', async ({ page, user, openDevice }) => {
  await stubCamera(page)
  const desktop = await openDevice('desktop')

  await test.step('pair from the signed-in web app', async () => {
    await signIn(desktop, user)
    await pairPhone(page, desktop)
  })

  await test.step('signing out on the web leaves the phone linked', async () => {
    await signOut(desktop)
    await page.reload()
    await expect(page.getByText('Log your first meal to see your progress')).toBeVisible()
  })

  const oats = page.getByRole('button', { name: /E2e Phone Oatmeal \(40 g\)/ })

  await test.step('add a food from search', async () => {
    await page.getByRole('link', { name: 'Add', exact: true }).click()
    await page.getByRole('tab', { name: 'Search' }).click()
    await page.getByPlaceholder('Search foods...').fill('e2e phone oatmeal')
    await oats.click()
    await page.getByRole('button', { name: 'Add 40 g' }).click()

    await expect(page).toHaveURL(/\/track/)
    await openLunch(page)
    await expect(page.getByRole('button', { name: /E2e Phone Oatmeal \(40 g\)\s*150 cal/ })).toBeVisible()
    expect(await loggedEntries(user.id)).toEqual([
      { date: TODAY, meal_type: 'lunch', servings: 1, calories: 150 },
    ])
  })

  const edited = page.getByRole('button', { name: /E2e Phone Oatmeal \(100 g\)\s*375 cal/ })

  await test.step('change servings', async () => {
    await swipeLeft(page, page.getByRole('button', { name: /E2e Phone Oatmeal \(40 g\)/ }))
    await page.getByRole('button', { name: 'Edit quantity' }).click()
    const sheet = page.getByRole('dialog', { name: 'Edit Entry' })
    await sheet.getByLabel('Amount in g').fill('100')
    await sheet.getByLabel('Amount in g').press('Enter')
    await expect(sheet.getByText('375 cal')).toBeVisible()

    const saved = page.waitForResponse((r) => r.request().method() === 'PATCH')
    await sheet.getByRole('button', { name: 'Save Changes' }).click()
    await saved
  })

  await test.step('the change survives a reload', async () => {
    await page.reload()
    await openLunch(page)
    await expect(edited).toBeVisible()
    expect(await loggedEntries(user.id)).toEqual([
      { date: TODAY, meal_type: 'lunch', servings: 2.5, calories: 375 },
    ])
  })

  await test.step('scan a barcode with the camera', async () => {
    await page.getByRole('link', { name: 'Add', exact: true }).click()
    await page.getByRole('tab', { name: 'Scan' }).click()
    await expect(page.getByRole('heading', { name: 'E2e Scanned Bar' })).toBeVisible()
    await page.getByRole('button', { name: 'Add to Log' }).click()

    await expect(page).toHaveURL(/\/track/)
    await page.reload()
    await openLunch(page)
    await expect(page.getByRole('button', { name: /E2e Scanned Bar.*200 cal/ })).toBeVisible()
    await expect(edited).toBeVisible()
  })

  await test.step('revoking on the web unlinks the phone', async () => {
    await signIn(desktop, user)
    await desktop.goto('/devices')
    await desktop.getByRole('button', { name: 'Revoke' }).click()
    await expect(desktop.getByText('Revoked', { exact: true })).toBeVisible()

    await page.goto('/home')
    await expect(page).toHaveURL(/\/link/)
  })
})

test('edit a logged saved meal, delete it and undo', async ({ page, user, openDevice }) => {
  const seeded = await seedLoggedMeal(user.id, 'E2e phone Bowl')
  const desktop = await openDevice('desktop')
  await signIn(desktop, user)
  await pairPhone(page, desktop)
  await page.getByRole('link', { name: 'Track', exact: true }).click()
  await openLunch(page)

  const row = (calories: number) =>
    page.getByRole('button', { name: new RegExp(`E2e phone Bowl.*${calories} cal`) })

  const changeServings = async (from: number, button: string) => {
    await swipeLeft(page, row(from))
    await page.getByRole('button', { name: 'Edit quantity' }).click()
    const sheet = page.getByRole('dialog', { name: 'Edit Entry' })
    await sheet.getByRole('button', { name: button }).click()
    await sheet.getByRole('button', { name: button }).click()
    const saved = page.waitForResponse((r) => r.request().method() === 'PATCH')
    await sheet.getByRole('button', { name: 'Save Changes' }).click()
    await saved
    await expect(sheet).toBeHidden()
  }

  await test.step('1 to 1.5 servings and back', async () => {
    await changeServings(301, 'Increase servings')
    await expect(row(452)).toBeVisible()
    await changeServings(452, 'Decrease servings')
    await expect(row(301)).toBeVisible()
    expect(await seeded.rows()).toEqual([seeded.entry])
  })

  await test.step('delete and undo restore the same entry', async () => {
    await swipeLeft(page, row(301))
    await page.getByRole('button', { name: 'Delete entry' }).click()
    await page.getByRole('alertdialog').getByRole('button', { name: 'Delete' }).click()
    await expect(row(301)).toBeHidden()

    const restored = page.waitForResponse((r) => r.url().endsWith('/api/log/restore'))
    await page.getByRole('button', { name: 'Undo' }).click()
    expect((await restored).status()).toBe(201)
    await page.reload()
    await openLunch(page)
    await expect(row(301)).toBeVisible()
    expect(await seeded.rows()).toEqual([seeded.entry])
  })
})
