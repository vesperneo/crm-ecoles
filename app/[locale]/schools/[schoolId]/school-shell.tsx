import { notFound, redirect } from 'next/navigation'
import type { ReactNode } from 'react'
import { direction, listMySchools, type Locale } from '@/lib/schools'
import { createSupabaseServerClient } from '@/lib/server/ssr'
import ar from '@/messages/ar.json'
import fr from '@/messages/fr.json'
import { SchoolNav, type NavGroup, type NavItem } from './school-nav'

const messages = { fr, ar }

type Section =
  | 'notifications'
  | 'messages'
  | 'students'
  | 'classes'
  | 'levels'
  | 'maternelle'
  | 'admissions'
  | 'attendance'
  | 'discipline'
  | 'grades'
  | 'homework'
  | 'timetable'
  | 'bulletins'
  | 'invoices'
  | 'payments'
  | 'import'
  | 'staff'
  | 'settings'

export async function SchoolShell({
  locale,
  schoolId,
  active,
  children,
}: {
  locale: Locale
  schoolId: string
  active: Section
  children: ReactNode
}) {
  const t = messages[locale].admin
  const appName = messages[locale].app.name
  const supabase = await createSupabaseServerClient()
  const {
    data: { user },
  } = await supabase.auth.getUser()
  if (!user) redirect(`/${locale}/login`)

  const schools = await listMySchools(supabase)
  const school = schools.find((item) => item.id === schoolId)
  if (!school) notFound()

  const roles = school.roles
  const isDirection = roles.includes('direction')
  const isSecretariat = roles.includes('secretariat')
  const isComptable = roles.includes('comptable')

  // Academics: direction + secretariat. Accounting: + comptable.
  // Settings (branding): direction only.
  const canViewAcademics = isDirection || isSecretariat
  const canViewAccounting = isDirection || isSecretariat || isComptable
  if (!canViewAcademics && !canViewAccounting) notFound()

  const item = (key: Section, label: string): NavItem => ({
    key,
    href: `/${locale}/schools/${schoolId}/${key}`,
    label,
  })

  const groups: NavGroup[] = [
    {
      label: t.navGroups.communication,
      items: [
        item('notifications', t.nav.notifications),
        ...(canViewAcademics ? [item('messages', t.nav.messages)] : []),
      ],
    },
  ]

  if (canViewAcademics) {
    groups.push({
      label: t.navGroups.academics,
      items: [
        item('students', t.nav.students),
        item('classes', t.nav.classes),
        item('levels', t.nav.levels),
        item('maternelle', t.nav.maternelle),
        item('admissions', t.nav.admissions),
        item('attendance', t.nav.attendance),
        item('discipline', t.nav.discipline),
        item('grades', t.nav.grades),
        item('homework', t.nav.homework),
        item('timetable', t.nav.timetable),
        item('bulletins', t.nav.bulletins),
        item('import', t.nav.import),
      ],
    })
  }

  if (canViewAccounting) {
    groups.push({
      label: t.navGroups.finance,
      items: [
        item('invoices', t.nav.invoices),
        item('payments', t.nav.payments),
      ],
    })
  }

  if (isDirection) {
    groups.push({
      label: t.navGroups.administration,
      items: [item('staff', t.nav.staff), item('settings', t.nav.settings)],
    })
  }

  const otherLocale: Locale = locale === 'fr' ? 'ar' : 'fr'

  return (
    <SchoolNav
      dir={direction(locale)}
      locale={locale}
      schoolName={school.name}
      pageTitle={t.nav[active]}
      appName={appName}
      groups={groups}
      active={active}
      schoolsHref={`/${locale}/schools`}
      schoolsLabel={t.nav.schools}
      switchHref={`/${otherLocale}/schools/${schoolId}/${active}`}
      switchLabel={t.a11y.language}
      labels={{
        skipToContent: t.a11y.skipToContent,
        openMenu: t.a11y.openMenu,
        closeMenu: t.a11y.closeMenu,
        mainNav: t.a11y.mainNav,
        language: t.a11y.language,
      }}
    >
      {children}
    </SchoolNav>
  )
}
