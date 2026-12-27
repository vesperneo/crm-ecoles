import Link from 'next/link'
import { notFound, redirect } from 'next/navigation'
import { Suspense } from 'react'
import { SchoolIcon, SlidersHorizontalIcon } from '@/components/icons'
import { direction, listMySchools, type Locale } from '@/lib/schools'
import { createSupabaseServerClient } from '@/lib/server/ssr'
import { secondaryButtonClass } from '@/lib/ui'
import ar from '@/messages/ar.json'
import fr from '@/messages/fr.json'
import { LocaleSwitch } from '../locale-switch'

const messages = { fr, ar }

export function generateStaticParams() {
  return [{ locale: 'fr' }, { locale: 'ar' }]
}

function resolveLocale(value: string): Locale {
  if (value === 'fr' || value === 'ar') return value
  notFound()
}

const primaryLinkClass =
  'mt-5 inline-flex min-h-11 w-fit cursor-pointer items-center justify-center rounded-lg bg-primary px-4 py-2 text-sm font-semibold text-on-primary transition-colors duration-200 hover:bg-primary-hover focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring focus-visible:ring-offset-2 focus-visible:ring-offset-card'

async function SchoolsContent({ locale }: { locale: Locale }) {
  const t = messages[locale]
  const supabase = await createSupabaseServerClient()

  const {
    data: { user },
  } = await supabase.auth.getUser()
  if (!user) redirect(`/${locale}/login`)

  const schools = await listMySchools(supabase)

  const { data: isAdmin, error: adminError } = await supabase.rpc(
    'is_platform_admin',
  )
  if (adminError) throw adminError

  const platformLink = isAdmin ? (
    <Link
      href={`/${locale}/platform`}
      className={`${secondaryButtonClass} mb-6`}
    >
      <SlidersHorizontalIcon className="size-4" />
      {t.platform.link}
    </Link>
  ) : null

  if (schools.length === 0) {
    return (
      <div>
        {platformLink}
        <div className="rounded-xl border border-dashed border-control bg-card px-6 py-10 text-center">
          <SchoolIcon className="mx-auto size-8 text-muted-foreground" />
          <p className="mt-3 text-base font-medium text-foreground">
            {t.schools.empty}
          </p>
        </div>
      </div>
    )
  }

  return (
    <div>
      {platformLink}
      <ul className="grid gap-4 sm:grid-cols-2">
        {schools.map((school) => (
          <li
            key={school.id}
            className="flex flex-col rounded-xl border border-border bg-card p-5 text-card-foreground shadow-sm transition-shadow duration-200 hover:shadow-md"
          >
            <div className="flex items-start gap-3">
              <span
                aria-hidden="true"
                className="flex size-10 shrink-0 items-center justify-center rounded-lg bg-primary-soft font-heading text-sm font-semibold text-primary-soft-foreground"
              >
                {school.name.trim().charAt(0).toUpperCase()}
              </span>
              <h2 className="min-w-0 pt-1.5 text-base font-semibold text-foreground">
                {school.name}
              </h2>
            </div>
            <div className="mt-4 flex flex-wrap gap-2">
              {school.roles.map((role) => (
                <span
                  key={role}
                  className="rounded-md bg-primary-soft px-2.5 py-1 text-xs font-semibold text-primary-soft-foreground"
                >
                  {t.schools.roles[role]}
                </span>
              ))}
            </div>
            {school.roles.some(
              (role) => role === 'direction' || role === 'secretariat',
            ) ? (
              <Link
                href={`/${locale}/schools/${school.id}/students`}
                className={primaryLinkClass}
              >
                {t.schools.manage}
              </Link>
            ) : null}
          </li>
        ))}
      </ul>
    </div>
  )
}

export default async function SchoolsPage({
  params,
}: {
  params: Promise<{ locale: string }>
}) {
  const { locale: rawLocale } = await params
  const locale = resolveLocale(rawLocale)
  const t = messages[locale]

  return (
    <main
      dir={direction(locale)}
      lang={locale}
      className="min-h-dvh bg-background px-4 py-10 text-foreground sm:px-6 sm:py-14"
    >
      <div className="mx-auto w-full max-w-4xl">
        <header className="flex flex-wrap items-start justify-between gap-4">
          <div className="flex items-start gap-3">
            <span
              aria-hidden="true"
              className="flex size-11 shrink-0 items-center justify-center rounded-xl bg-primary font-heading text-lg font-semibold text-on-primary"
            >
              C
            </span>
            <div>
              <p className="font-heading text-xs font-semibold uppercase tracking-[0.18em] text-primary">
                {t.app.name}
              </p>
              <h1 className="mt-1 text-3xl font-semibold tracking-tight text-foreground">
                {t.schools.title}
              </h1>
              <p className="mt-1 text-sm text-muted-foreground">
                {t.schools.subtitle}
              </p>
            </div>
          </div>
          <LocaleSwitch
            locale={locale}
            paths={{ fr: '/fr/schools', ar: '/ar/schools' }}
            label={t.login.language}
          />
        </header>

        <div className="mt-8">
          <Suspense
            fallback={
              <div
                role="status"
                className="rounded-xl border border-border bg-card px-5 py-6 text-sm text-muted-foreground"
              >
                {t.schools.loading}
              </div>
            }
          >
            <SchoolsContent locale={locale} />
          </Suspense>
        </div>
      </div>
    </main>
  )
}
