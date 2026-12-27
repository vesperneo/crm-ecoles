import { expect, test, type Locator, type Page } from '@playwright/test'
import arMessages from '../messages/ar.json'
import frMessages from '../messages/fr.json'
import { readFixture, storageStatePath } from './support'

test.use({ storageState: storageStatePath })

const VIEWPORTS = [
  { name: 'mobile-375', width: 375, height: 812 },
  { name: 'tablet-768', width: 768, height: 1024 },
  { name: 'laptop-1024', width: 1024, height: 768 },
  { name: 'desktop-1440', width: 1440, height: 900 },
] as const

function schoolPath(
  locale: 'fr' | 'ar',
  schoolId: string,
  section = 'notifications',
) {
  return `/${locale}/schools/${schoolId}/${section}`
}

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

test('school workspace fits all target viewports and switches shell mode', async ({
  page,
}) => {
  const fixture = await readFixture()

  for (const viewport of VIEWPORTS) {
    await test.step(viewport.name, async () => {
      await page.setViewportSize({
        width: viewport.width,
        height: viewport.height,
      })
      await page.goto(schoolPath('fr', fixture.schoolId))

      const heading = page.getByRole('heading', {
        level: 1,
        name: frMessages.admin.nav.notifications,
      })
      await expect(heading).toHaveClass(/sr-only/)

      const aside = page.locator('#school-nav-panel')
      const toggle = page.getByRole('button', {
        name: frMessages.admin.a11y.openMenu,
      })

      if (viewport.width >= 1024) {
        await expect(aside).toBeVisible()
        await expect(toggle).toBeHidden()
      } else {
        await expect(aside).toBeHidden()
        await expect(toggle).toBeVisible()
        await expectMinTouchTarget(toggle)
      }

      await expectNoHorizontalOverflow(page)
    })
  }
})

test('desktop shell exposes active navigation, skip link and visible focus', async ({
  page,
}) => {
  const fixture = await readFixture()
  await page.setViewportSize({ width: 1440, height: 900 })
  await page.goto(schoolPath('fr', fixture.schoolId))

  const aside = page.locator('#school-nav-panel')
  await expect(aside).toBeVisible()

  const mainNav = page.getByRole('navigation', {
    name: frMessages.admin.a11y.mainNav,
  })
  const active = mainNav.getByRole('link', {
    name: frMessages.admin.nav.notifications,
    exact: true,
  })
  await expect(active).toHaveAttribute('aria-current', 'page')
  await expectMinTouchTarget(active)

  const students = mainNav.getByRole('link', {
    name: frMessages.admin.nav.students,
    exact: true,
  })
  await expect(students).not.toHaveAttribute('aria-current', 'page')
  await expectMinTouchTarget(students)
  await expect(
    page.getByText(frMessages.admin.navGroups.finance, { exact: true }),
  ).toBeVisible()
  await expect(
    page.getByText(frMessages.admin.navGroups.administration, { exact: true }),
  ).toBeVisible()

  const skipLink = page.getByRole('link', {
    name: frMessages.admin.a11y.skipToContent,
  })
  await expect(skipLink).toHaveClass(/sr-only/)

  await page.keyboard.press('Tab')
  await expect(skipLink).toBeFocused()
  const skipBox = await skipLink.boundingBox()
  expect(skipBox).not.toBeNull()
  expect(skipBox!.height).toBeGreaterThanOrEqual(44)

  const focusStyle = await skipLink.evaluate((element) => {
    const style = getComputedStyle(element)
    return { outlineStyle: style.outlineStyle, outlineWidth: style.outlineWidth }
  })
  expect(focusStyle.outlineStyle).toBe('solid')
  expect(focusStyle.outlineWidth).toBe('2px')

  await page.keyboard.press('Enter')
  await expect(page.locator('#main-content')).toBeFocused()
})

for (const viewport of [
  { name: 'mobile-375', width: 375, height: 812 },
  { name: 'tablet-768', width: 768, height: 1024 },
] as const) {
  test(`mobile navigation drawer traps focus and restores it (${viewport.name})`, async ({
    page,
  }) => {
    const fixture = await readFixture()
    await page.setViewportSize({
      width: viewport.width,
      height: viewport.height,
    })
    await page.goto(schoolPath('fr', fixture.schoolId))

    const toggle = page.getByRole('button', {
      name: frMessages.admin.a11y.openMenu,
    })
    const close = page.getByRole('button', {
      name: frMessages.admin.a11y.closeMenu,
    })
    const aside = page.locator('#school-nav-panel')

    await expect(toggle).toBeVisible()
    await expect(toggle).toHaveAttribute('aria-expanded', 'false')
    await expect(toggle).toHaveAttribute('aria-controls', 'school-nav-panel')
    await expect(aside).toBeHidden()
    await expectMinTouchTarget(toggle)

    await toggle.focus()
    await page.keyboard.press('Enter')
    await expect(aside).toBeVisible()
    await expect(aside).toHaveAttribute('role', 'dialog')
    await expect(aside).toHaveAttribute('aria-modal', 'true')
    await expect(aside).toHaveAttribute('aria-label', fixture.schoolName)
    await expect(toggle).toHaveAttribute('aria-expanded', 'true')
    await expect(close).toBeFocused()
    await expectMinTouchTarget(close)

    const asideBox = await aside.boundingBox()
    expect(asideBox).not.toBeNull()
    expect(asideBox!.x).toBeLessThanOrEqual(1)
    expect(asideBox!.height).toBeGreaterThanOrEqual(viewport.height - 1)

    expect(await page.evaluate(() => document.body.style.overflow)).toBe(
      'hidden',
    )

    const focusInsideAside = () =>
      page.evaluate(() => {
        const panel = document.querySelector('#school-nav-panel')
        return !!panel && !!document.activeElement && panel.contains(document.activeElement)
      })

    // Shift+Tab moves to the school link, then wraps to the last control
    // (the language switch) when going past the first focusable element.
    await page.keyboard.press('Shift+Tab')
    expect(await focusInsideAside()).toBe(true)
    expect(
      await page.evaluate(() =>
        document.activeElement?.getAttribute('href'),
      ),
    ).toBe('/fr/schools')
    await page.keyboard.press('Shift+Tab')
    expect(await focusInsideAside()).toBe(true)
    expect(
      await page.evaluate(() =>
        document.activeElement?.getAttribute('aria-label'),
      ),
    ).toBe(frMessages.admin.a11y.language)

    // Tab from the last focusable element wraps back to the first one,
    // then to the close button.
    await page.keyboard.press('Tab')
    expect(await focusInsideAside()).toBe(true)
    expect(
      await page.evaluate(() =>
        document.activeElement?.getAttribute('href'),
      ),
    ).toBe('/fr/schools')
    await page.keyboard.press('Tab')
    await expect(close).toBeFocused()

    for (let index = 0; index < 8; index += 1) {
      await page.keyboard.press('Tab')
      expect(await focusInsideAside()).toBe(true)
    }

    await page.keyboard.press('Escape')
    await expect(aside).toBeHidden()
    await expect(toggle).toHaveAttribute('aria-expanded', 'false')
    await expect(toggle).toBeFocused()
    expect(await page.evaluate(() => document.body.style.overflow)).toBe('')

    // Reopen from the keyboard, then close by clicking the overlay.
    await page.keyboard.press('Enter')
    await expect(aside).toBeVisible()
    await page.mouse.click(viewport.width - 8, 80)
    await expect(aside).toBeHidden()
    await expect(toggle).toBeFocused()
  })
}

test('Arabic workspace renders RTL with mirrored desktop sidebar and switch', async ({
  page,
}) => {
  const fixture = await readFixture()
  await page.setViewportSize({ width: 1440, height: 900 })
  await page.goto(schoolPath('ar', fixture.schoolId))

  await expect(page.locator('div[dir="rtl"][lang="ar"]')).toBeVisible()
  await expect(
    page.getByRole('heading', {
      level: 1,
      name: arMessages.admin.nav.notifications,
    }),
  ).toHaveClass(/sr-only/)

  const aside = page.locator('#school-nav-panel')
  await expect(aside).toBeVisible()
  const asideBox = await aside.boundingBox()
  expect(asideBox).not.toBeNull()
  expect(Math.abs(asideBox!.x + asideBox!.width - 1440)).toBeLessThanOrEqual(2)

  const mainNav = page.getByRole('navigation', {
    name: arMessages.admin.a11y.mainNav,
  })
  const active = mainNav.getByRole('link', {
    name: arMessages.admin.nav.notifications,
    exact: true,
  })
  await expect(active).toHaveAttribute('aria-current', 'page')
  await expect(
    page.getByText(arMessages.admin.navGroups.finance, { exact: true }),
  ).toBeVisible()

  await expectNoHorizontalOverflow(page)

  const switchLink = aside.locator('a[hreflang="fr"]')
  await expect(switchLink).toHaveAttribute(
    'href',
    schoolPath('fr', fixture.schoolId),
  )
  await expect(switchLink).toHaveAttribute('lang', 'fr')
  await expect(switchLink).toHaveAttribute('dir', 'ltr')
  await switchLink.click()

  await expect(page).toHaveURL(
    new RegExp(`${schoolPath('fr', fixture.schoolId).replaceAll('/', '\\/')}$`),
  )
  await expect(page.locator('div[dir="ltr"][lang="fr"]')).toBeVisible()
  await expect(
    page.getByRole('heading', {
      level: 1,
      name: frMessages.admin.nav.notifications,
    }),
  ).toHaveText(frMessages.admin.nav.notifications)
})

test('Arabic mobile drawer opens from the right with translated labels', async ({
  page,
}) => {
  const fixture = await readFixture()
  await page.setViewportSize({ width: 375, height: 812 })
  await page.goto(schoolPath('ar', fixture.schoolId))

  const toggle = page.getByRole('button', {
    name: arMessages.admin.a11y.openMenu,
  })
  await expect(toggle).toBeVisible()
  await toggle.click()

  const aside = page.locator('#school-nav-panel')
  await expect(aside).toBeVisible()
  await expect(aside).toHaveAttribute('role', 'dialog')
  await expect(aside).toHaveAttribute('aria-label', fixture.schoolName)

  const close = page.getByRole('button', {
    name: arMessages.admin.a11y.closeMenu,
  })
  await expect(close).toBeFocused()

  const asideBox = await aside.boundingBox()
  expect(asideBox).not.toBeNull()
  expect(asideBox!.x).toBeGreaterThan(0)
  expect(Math.abs(asideBox!.x + asideBox!.width - 375)).toBeLessThanOrEqual(2)

  await page.keyboard.press('Escape')
  await expect(aside).toBeHidden()
  await expect(toggle).toBeFocused()
})
