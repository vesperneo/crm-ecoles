import Link from 'next/link'
import { notFound, redirect } from 'next/navigation'
import type { ReactNode } from 'react'
import { direction, listMySchools, type Locale } from '@/lib/schools'
import { createSupabaseServerClient } from '@/lib/server/ssr'
import ar from '@/messages/ar.json'
import fr from '@/messages/fr.json'

const messages = { fr, ar }

type Section =
  | 'notifications'
  | 'students'
  | 'classes'
  | 'levels'
  | 'maternelle'
  | 'admissions'
  | 'attendance'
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

  // Notifications: every web staff member (inbox + broadcast gate inside).
  const nav: { key: Section; href: string; label: string }[] = [
    {
      key: 'notifications',
      href: `/${locale}/schools/${schoolId}/notifications`,
      label: t.nav.notifications,
    },
  ]

  if (canViewAcademics) {
    nav.push(
      {
        key: 'students',
        href: `/${locale}/schools/${schoolId}/students`,
        label: t.nav.students,
      },
      {
        key: 'classes',
        href: `/${locale}/schools/${schoolId}/classes`,
        label: t.nav.classes,
      },
      {
        key: 'levels',
        href: `/${locale}/schools/${schoolId}/levels`,
        label: t.nav.levels,
      },
      {
        key: 'maternelle',
        href: `/${locale}/schools/${schoolId}/maternelle`,
        label: t.nav.maternelle,
      },
      {
        key: 'admissions',
        href: `/${locale}/schools/${schoolId}/admissions`,
        label: t.nav.admissions,
      },
      {
        key: 'attendance',
        href: `/${locale}/schools/${schoolId}/attendance`,
        label: t.nav.attendance,
      },
      {
        key: 'grades',
        href: `/${locale}/schools/${schoolId}/grades`,
        label: t.nav.grades,
      },
      {
        key: 'homework',
        href: `/${locale}/schools/${schoolId}/homework`,
        label: t.nav.homework,
      },
      {
        key: 'timetable',
        href: `/${locale}/schools/${schoolId}/timetable`,
        label: t.nav.timetable,
      },
      {
        key: 'bulletins',
        href: `/${locale}/schools/${schoolId}/bulletins`,
        label: t.nav.bulletins,
      },
      {
        key: 'import',
        href: `/${locale}/schools/${schoolId}/import`,
        label: t.nav.import,
      },
    )
  }

  if (canViewAccounting) {
    nav.push(
      {
        key: 'invoices',
        href: `/${locale}/schools/${schoolId}/invoices`,
        label: t.nav.invoices,
      },
      {
        key: 'payments',
        href: `/${locale}/schools/${schoolId}/payments`,
        label: t.nav.payments,
      },
    )
  }

  if (isDirection) {
    nav.push(
      {
        key: 'staff',
        href: `/${locale}/schools/${schoolId}/staff`,
        label: t.nav.staff,
      },
      {
        key: 'settings',
        href: `/${locale}/schools/${schoolId}/settings`,
        label: t.nav.settings,
      },
    )
  }

  return (
    <main
      dir={direction(locale)}
      lang={locale}
      className="min-h-screen bg-zinc-50 px-6 py-10 dark:bg-black"
    >
      <div className="mx-auto w-full max-w-5xl">
        <div className="flex flex-wrap items-center justify-between gap-4 print:hidden">
          <div>
            <p className="text-sm font-semibold uppercase tracking-[0.2em] text-emerald-700 dark:text-emerald-400">
              {messages[locale].app.name}
            </p>
            <h1 className="mt-2 text-3xl font-semibold tracking-tight text-zinc-950 dark:text-white">
              {school.name}
            </h1>
          </div>
          <Link
            href={`/${locale}/schools`}
            className="rounded-full border border-zinc-300 px-4 py-2 text-sm font-medium text-zinc-700 transition hover:border-emerald-500 hover:text-emerald-700 dark:border-zinc-700 dark:text-zinc-200"
          >
            {t.nav.schools}
          </Link>
        </div>

        <nav className="mt-6 flex flex-wrap gap-2 border-b border-zinc-200 pb-4 dark:border-zinc-800 print:hidden">
          {nav.map((item) => (
            <Link
              key={item.key}
              href={item.href}
              aria-current={item.key === active ? 'page' : undefined}
              className={
                item.key === active
                  ? 'rounded-full bg-emerald-700 px-4 py-2 text-sm font-semibold text-white dark:bg-emerald-600'
                  : 'rounded-full px-4 py-2 text-sm font-medium text-zinc-600 transition hover:text-emerald-700 dark:text-zinc-300 dark:hover:text-emerald-400'
              }
            >
              {item.label}
            </Link>
          ))}
        </nav>

        <div className="mt-8">{children}</div>
      </div>
    </main>
  )
}
