import type { Page } from '@playwright/test'
import { expect, type SyntheticUser } from './fixtures'
import { registerSecret } from './secrets'

export async function signIn(page: Page, user: SyntheticUser) {
  // Wait for hydration, otherwise the browser submits the form natively.
  await page.goto('/login', { waitUntil: 'networkidle' })
  await page.getByLabel('Email').fill(user.email)
  await page.getByLabel('Password', { exact: true }).fill(user.password)
  await page.getByRole('button', { name: 'Sign In' }).click()
  await expect(page).toHaveURL(/\/reports/)
}

export async function signOut(page: Page) {
  await page.getByRole('button', { name: 'Sign Out' }).click()
  await expect(page).toHaveURL(/\/landing/)
  // The session is gone, not just navigated away from.
  await page.goto('/devices')
  await expect(page).toHaveURL(/\/landing/)
}

/** The phone shows a code; the signed-in desktop claims it. */
export async function pairPhone(phone: Page, desktop: Page) {
  // ?pwa=true stands in for an installed (standalone) app.
  // The button only renders after hydration, so no extra wait is needed.
  await phone.goto('/link?pwa=true')
  await phone.getByRole('button', { name: 'Link Device' }).click()

  const shown = phone.getByText(/^[A-Z2-9]{3} [A-Z2-9]{3}$/)
  await expect(shown).toBeVisible()
  const code = (await shown.innerText()).trim()
  registerSecret(code)
  registerSecret(code.replace(' ', ''))

  await desktop.goto('/devices')
  await desktop.getByRole('button', { name: 'Link a Device' }).click()
  const dialog = desktop.getByRole('dialog')
  await dialog.getByPlaceholder('ABC 123').fill(code.replace(' ', ''))
  await dialog.getByRole('button', { name: 'Link Device' }).click()
  await expect(dialog.getByText('linked successfully!')).toBeVisible()

  await expect(phone).toHaveURL(/\/home/, { timeout: 15_000 })
}
