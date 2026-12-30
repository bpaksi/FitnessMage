import { expect, test } from './support/fixtures'
import { pairPhone, signIn, signOut } from './support/journeys'

test('sign in, pair a phone, add a food, change servings, reload and sign out', async ({
  page,
  user,
  openDevice,
}) => {
  const food = 'E2e Desktop Granola'
  const meal = 'E2e Desktop Bowl'

  await test.step('sign in', () => signIn(page, user))

  await test.step('pair a phone', async () => {
    await pairPhone(await openDevice('phone'), page)
    await page.reload()
    await expect(page.getByRole('button', { name: 'Revoke' })).toBeVisible()
  })

  await test.step('add a food to the library from search', async () => {
    await page.getByRole('link', { name: 'Foods' }).click()
    await page.getByRole('button', { name: 'New Food' }).click()
    await page.getByPlaceholder('Search foods and brands...').fill(food.toLowerCase())
    await page.getByRole('button', { name: new RegExp(food) }).click()
    await page.getByRole('button', { name: 'Create Food' }).click()

    await expect(page.getByRole('row', { name: new RegExp(`${food}.*40 g.*150`) })).toBeVisible()
    await page.reload()
    await expect(page.getByRole('row', { name: new RegExp(food) })).toBeVisible()
  })

  await test.step('save a meal with 2.5 servings', async () => {
    await page.getByRole('link', { name: 'Meals' }).click()
    await page.getByRole('button', { name: 'New Meal' }).click()
    await page.getByPlaceholder('e.g. Chicken & Rice Bowl').fill(meal)
    await page.getByRole('button', { name: 'Add Food' }).click()
    await page.getByPlaceholder('Search by name or brand...').fill(food.toLowerCase())
    await page.getByRole('button', { name: new RegExp(food) }).click()
    await page.getByRole('spinbutton').last().fill('2.5')
    await page.getByRole('button', { name: 'Create', exact: true }).click()

    await page.reload()
    await expect(page.getByText(`${food} (40 g) x2.5`)).toBeVisible()
    await expect(page.getByText('375 cal')).toBeVisible()
  })

  await test.step('change servings and reload', async () => {
    // The edit button is an icon with no accessible name.
    await page.locator('button:has(svg.lucide-pencil)').click()
    await page.getByRole('spinbutton').last().fill('3')
    await page.getByRole('button', { name: 'Update' }).click()
    await expect(page.getByRole('heading', { name: 'Saved Meals' })).toBeVisible()

    await page.reload()
    await expect(page.getByText(`${food} (40 g) x3`)).toBeVisible()
    await expect(page.getByText('450 cal')).toBeVisible()
  })

  await test.step('sign out', () => signOut(page))
})
