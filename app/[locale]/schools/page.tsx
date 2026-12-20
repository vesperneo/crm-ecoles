import Link from 'next/link'
import { notFound, redirect } from 'next/navigation'
import { Suspense } from 'react'
import { direction, listMySchools, type Locale } from '@/lib/schools'
import { createSupabaseServerClient } from '@/lib/server/ssr'
import ar from '@/messages/ar.json'
import fr from '@/messages/fr.json'

const messages = { fr, ar }

export function generateStaticParams() {
  return [{ locale: 'fr' }, { locale: 'ar' }]
}

function resolveLocale(value: string): Locale {
  if (value === 'fr' || value === 'ar') return value
  notFound()
}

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
      className="inline-block rounded-full border border-zinc-300 px-4 py-2 text-sm font-medium text-zinc-700 transition hover:border-emerald-500 hover:text-emerald-700 dark:border-zinc-700 dark:text-zinc-200"
    >
      {t.platform.link}
    </Link>
  ) : null

  if (schools.length === 0) {
    return (
      <div className="space-y-6">
        {platformLink}
        <div className="rounded-2xl border border-dashed border-zinc-300 bg-white px-6 py-10 text-center dark:border-zinc-700 dark:bg-zinc-950">
          <p className="text-base font-medium text-zinc-700 dark:text-zinc-200">
            {t.schools.empty}
          </p>
        </div>
      </div>
    )
  }

  return (
    <div className="space-y-6">
      {platformLink}
      <ul className="grid gap-4 sm:grid-cols-2">
        {schools.map((school) => (
          <li
            key={school.id}
            className="rounded-2xl border border-zinc-200 bg-white p-6 shadow-sm dark:border-zinc-800 dark:bg-zinc-950"
          >
            <h2 className="text-lg font-semibold text-zinc-950 dark:text-white">
              {school.name}
            </h2>
            <div className="mt-4 flex flex-wrap gap-2">
              {school.roles.map((role) => (
                <span
                  key={role}
                  className="rounded-full bg-emerald-50 px-3 py-1 text-xs font-medium text-emerald-800 dark:bg-emerald-950/60 dark:text-emerald-300"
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
                className="mt-4 inline-block rounded-full bg-emerald-700 px-4 py-2 text-sm font-semibold text-white transition hover:bg-emerald-800 dark:bg-emerald-600 dark:hover:bg-emerald-500"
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
      className="min-h-screen bg-zinc-50 px-6 py-16 dark:bg-black"
    >
      <div className="mx-auto w-full max-w-3xl">
        <p className="text-sm font-semibold uppercase tracking-[0.2em] text-emerald-700 dark:text-emerald-400">
          {t.app.name}
        </p>
        <h1 className="mt-3 text-3xl font-semibold tracking-tight text-zinc-950 dark:text-white">
          {t.schools.title}
        </h1>
        <p className="mt-2 text-sm text-zinc-600 dark:text-zinc-400">
          {t.schools.subtitle}
        </p>

        <div className="mt-10">
          <Suspense
            fallback={
              <p className="text-sm text-zinc-500 dark:text-zinc-400">
                {t.schools.loading}
              </p>
            }
          >
            <SchoolsContent locale={locale} />
          </Suspense>
        </div>
      </div>
    </main>
  )
}
