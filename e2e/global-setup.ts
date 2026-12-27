import { chromium, type FullConfig } from '@playwright/test'
import frMessages from '../messages/fr.json'
import {
  clearStorageState,
  createFixture,
  fixtureExists,
  readFixture,
  storageStatePath,
  writeFixture,
  type E2EFixture,
} from './support'

async function loadOrCreateFixture(): Promise<E2EFixture> {
  try {
    const existing = await readFixture()
    if (await fixtureExists(existing)) return existing
  } catch {
    // Pas encore de fixture local : on en crée un ci-dessous.
  }

  const created = await createFixture()
  await writeFixture(created)
  return created
}

export default async function globalSetup(config: FullConfig) {
  const baseURL = config.projects[0]?.use.baseURL
  if (!baseURL) {
    throw new Error('baseURL manquant dans playwright.config.ts')
  }

  const fixture = await loadOrCreateFixture()

  try {
    const browser = await chromium.launch()
    try {
      const context = await browser.newContext({ baseURL })
      const page = await context.newPage()

      await page.goto('/fr/login')
      await page.locator('#email').fill(fixture.email)
      await page.locator('#password').fill(fixture.password)
      await page
        .getByRole('button', { name: frMessages.login.submit, exact: true })
        .click()
      await page.waitForURL('**/fr/schools', { timeout: 30_000 })

      await context.storageState({ path: storageStatePath })
      await context.close()
    } finally {
      await browser.close()
    }
  } catch (error) {
    await clearStorageState()
    throw error
  }

  // La session (cookies) ne doit pas rester sur disque après les tests.
  // Le fixture synthétique reste mémorisé pour être réutilisé au prochain run :
  // le garde-fou SQL `last_direction` interdit de supprimer le dernier membre
  // direction d'une école, y compris en cascade.
  return async () => {
    await clearStorageState()
  }
}
