import { expect, test, type Locator, type Page } from '@playwright/test'
import arMessages from '../messages/ar.json'
import frMessages from '../messages/fr.json'
import { readFixture } from './support'

const catalogs = { fr: frMessages, ar: arMessages } as const

const VIEWPORTS = [
  { name: 'mobile-375', width: 375, height: 812 },
  { name: 'tablet-768', width: 768, height: 1024 },
  { name: 'laptop-1024', width: 1024, height: 768 },
  { name: 'desktop-1440', width: 1440, height: 900 },
] as const

async function expectNoHorizontalOverflow(page: Page) {
  const metrics = await page.evaluate(() => ({
    scrollWidth: document.documentElement.scrollWidth,
    innerWidth: window.innerWidth,
  }))
  expect(
    metrics.scrollWidth,
    `scrollWidth=${metrics.scrollWidth} innerWidth=${metrics.innerWidth}`,
  ).toBeLessThanOrEqual(metrics.innerWidth + 1)
}

async function expectMinTouchTarget(locator: Locator) {
  const box = await locator.boundingBox()
  expect(box, 'element should be visible').not.toBeNull()
  expect(box!.height).toBeGreaterThanOrEqual(44)
  expect(box!.width).toBeGreaterThanOrEqual(44)
}

for (const locale of ['fr', 'ar'] as const) {
  for (const viewport of VIEWPORTS) {
    test(`login ${locale} at ${viewport.name} renders its controls without overflow`, async ({
      page,
    }) => {
      const t = catalogs[locale]
      await page.setViewportSize({
        width: viewport.width,
        height: viewport.height,
      })
      await page.goto(`/${locale}/login`)

      const main = page.locator('main:visible')
      await expect(main).toHaveAttribute('lang', locale)
      await expect(main).toHaveAttribute('dir', locale === 'ar' ? 'rtl' : 'ltr')

      const heading = page.getByRole('heading', {
        level: 1,
        name: t.login.title,
      })
      await expect(heading).toBeVisible()
      await expect(page.getByLabel(t.login.email, { exact: true })).toBeVisible()
      await expect(
        page.getByLabel(t.login.password, { exact: true }),
      ).toBeVisible()

      await expectMinTouchTarget(
        page.getByRole('button', { name: t.login.submit, exact: true }),
      )
      await expectMinTouchTarget(
        page.getByRole('button', { name: t.login.showPassword }),
      )
      await expectMinTouchTarget(
        page.getByRole('link', { name: 'Français', exact: true }),
      )
      await expectMinTouchTarget(
        page.getByRole('link', { name: 'العربية', exact: true }),
      )

      const languageSwitch = page.getByRole('navigation', {
        name: t.login.language,
      })
      const switchBox = await languageSwitch.boundingBox()
      const headingBox = await heading.boundingBox()
      expect(switchBox).not.toBeNull()
      expect(headingBox).not.toBeNull()
      expect(switchBox!.x).toBeGreaterThanOrEqual(0)
      expect(switchBox!.x + switchBox!.width).toBeLessThanOrEqual(
        viewport.width + 1,
      )
      // The language switch has its own row and never overlaps the form.
      expect(switchBox!.y + switchBox!.height).toBeLessThanOrEqual(
        headingBox!.y + 1,
      )

      await expectNoHorizontalOverflow(page)
    })
  }
}

test('login switches between French LTR and Arabic RTL', async ({ page }) => {
  await page.goto('/fr/login')
  await expect(page.locator('main:visible')).toHaveAttribute('dir', 'ltr')

  await page.getByRole('link', { name: 'العربية', exact: true }).click()
  await expect(page).toHaveURL(/\/ar\/login$/)
  await expect(page.locator('main:visible')).toHaveAttribute('dir', 'rtl')
  await expect(page.locator('main:visible')).toHaveAttribute('lang', 'ar')
  await expect(
    page.getByRole('heading', { level: 1, name: arMessages.login.title }),
  ).toBeVisible()

  await page.getByRole('link', { name: 'Français', exact: true }).click()
  await expect(page).toHaveURL(/\/fr\/login$/)
  await expect(page.locator('main:visible')).toHaveAttribute('dir', 'ltr')
})

test('password visibility toggle exposes its state to assistive tech', async ({
  page,
}) => {
  await page.goto('/fr/login')
  const password = page.getByLabel(frMessages.login.password, { exact: true })
  await expect(password).toHaveAttribute('type', 'password')

  const showButton = page.getByRole('button', {
    name: frMessages.login.showPassword,
  })
  await expect(showButton).toHaveAttribute('aria-pressed', 'false')
  await showButton.focus()
  await page.keyboard.press('Enter')

  await expect(password).toHaveAttribute('type', 'text')
  const hideButton = page.getByRole('button', {
    name: frMessages.login.hidePassword,
  })
  await expect(hideButton).toHaveAttribute('aria-pressed', 'true')
})

test('invalid credentials show a linked alert without leaving the page', async ({
  page,
}) => {
  const fixture = await readFixture()
  await page.goto('/fr/login')
  const email = page.getByLabel(frMessages.login.email, { exact: true })
  const password = page.getByLabel(frMessages.login.password, { exact: true })
  await email.fill(fixture.email)
  await password.fill('Wrong-Password-123!')
  await page
    .getByRole('button', { name: frMessages.login.submit, exact: true })
    .click()

  const alert = page.locator('#login-error')
  await expect(alert).toBeVisible()
  await expect(alert).toHaveAttribute('role', 'alert')
  await expect(alert).toHaveText(frMessages.login.invalid)
  await expect(email).toHaveAttribute('aria-invalid', 'true')
  await expect(email).toHaveAttribute('aria-describedby', 'login-error')
  await expect(password).toHaveAttribute('aria-invalid', 'true')
  await expect(page).toHaveURL(/\/fr\/login$/)
})

test.describe('dark color scheme and reduced motion preferences', () => {
  test.use({ colorScheme: 'dark', reducedMotion: 'reduce' })

  test('apply runtime dark tokens and strip animations', async ({ page }) => {
    await page.goto('/fr/login')
    const submit = page.getByRole('button', {
      name: frMessages.login.submit,
      exact: true,
    })
    await expect(submit).toBeVisible()

    const styles = await page.evaluate(() => {
      const bodyStyle = getComputedStyle(document.body)
      const button = document.querySelector<HTMLButtonElement>(
        'form button[type="submit"]',
      )
      const duration = button
        ? getComputedStyle(button).transitionDuration
        : 'unknown'
      return {
        background: bodyStyle.backgroundColor,
        color: bodyStyle.color,
        duration: Math.max(
          ...duration.split(',').map((value) => parseFloat(value)),
        ),
        darkScheme: window.matchMedia('(prefers-color-scheme: dark)').matches,
        reducedMotion: window.matchMedia('(prefers-reduced-motion: reduce)')
          .matches,
      }
    })

    expect(styles.darkScheme).toBe(true)
    expect(styles.reducedMotion).toBe(true)
    expect(styles.background).toBe('rgb(11, 20, 22)')
    expect(styles.color).toBe('rgb(230, 244, 241)')
    expect(styles.duration).toBeLessThanOrEqual(0.001)
  })
})
