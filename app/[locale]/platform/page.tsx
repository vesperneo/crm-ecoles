import { notFound, redirect } from 'next/navigation'
import { getUserEmails } from '@/lib/server/admin'
import { direction, type Locale } from '@/lib/schools'
import { createSupabaseServerClient } from '@/lib/server/ssr'
import ar from '@/messages/ar.json'
import fr from '@/messages/fr.json'
import { LocaleSwitch } from '../locale-switch'
import {
  PlatformConsole,
  type PlatformSchool,
  type PlatformStaff,
} from './platform-console'

const messages = { fr, ar }

export const instant = false

function resolveLocale(value: string): Locale {
  if (value === 'fr' || value === 'ar') return value
  notFound()
}

type SchoolRow = { id: string; name: string; status: string; created_at: string }

type SubscriptionRow = {
  school_id: string
  plan: string
  starts_on: string | null
  ends_on: string | null
  amount: string | number | null
  notes: string | null
}

export default async function PlatformPage({
  params,
}: {
  params: Promise<{ locale: string }>
}) {
  const { locale: rawLocale } = await params
  const locale = resolveLocale(rawLocale)
  const t = messages[locale]

  const supabase = await createSupabaseServerClient()
  const {
    data: { user },
  } = await supabase.auth.getUser()
  if (!user) redirect(`/${locale}/login`)

  const { data: isAdmin, error: adminError } = await supabase.rpc(
    'is_platform_admin',
  )
  if (adminError) throw adminError
  if (!isAdmin) notFound()

  const { data: schoolData, error: schoolError } = await supabase
    .from('schools')
    .select('id, name, status, created_at')
    .order('name')
  if (schoolError) throw schoolError

  const { data: subscriptionData, error: subscriptionError } = await supabase
    .from('subscriptions')
    .select('school_id, plan, starts_on, ends_on, amount, notes')
  if (subscriptionError) throw subscriptionError

  const subscriptionBySchool = new Map<
    string,
    PlatformSchool['subscription']
  >(
    ((subscriptionData ?? []) as unknown as SubscriptionRow[]).map((row) => [
      row.school_id,
      {
        plan: row.plan,
        startsOn: row.starts_on,
        endsOn: row.ends_on,
        amount: row.amount,
        notes: row.notes,
      },
    ]),
  )

  // Staff memberships (lot 16) — readable by the platform admin via the RLS
  // policy `memberships_select_platform_admin`. Emails resolved server-side.
  const { data: memberData, error: memberError } = await supabase
    .from('memberships')
    .select('id, school_id, user_id, role')
    .in('role', ['direction', 'secretariat', 'comptable', 'enseignant'])
  if (memberError) throw memberError

  const memberRows = (memberData ?? []) as unknown as {
    id: string
    school_id: string
    user_id: string
    role: string
  }[]
  const staffEmails = await getUserEmails([
    ...new Set(memberRows.map((row) => row.user_id)),
  ])
  const staffBySchool = new Map<string, PlatformStaff[]>()
  for (const row of memberRows) {
    const list = staffBySchool.get(row.school_id) ?? []
    list.push({
      membershipId: row.id,
      email: staffEmails.get(row.user_id) ?? row.user_id,
      role: row.role,
    })
    staffBySchool.set(row.school_id, list)
  }

  const schools: PlatformSchool[] = (
    (schoolData ?? []) as unknown as SchoolRow[]
  ).map((row) => ({
    id: row.id,
    name: row.name,
    status: row.status,
    createdAt: row.created_at,
    subscription: subscriptionBySchool.get(row.id) ?? null,
    staff: staffBySchool.get(row.id) ?? [],
  }))

  return (
    <main
      dir={direction(locale)}
      lang={locale}
      className="min-h-dvh bg-background px-4 py-8 text-foreground sm:px-6 sm:py-10"
    >
      <div className="mx-auto w-full max-w-6xl space-y-6">
        <header className="flex flex-wrap items-start justify-between gap-4">
          <div>
            <p className="font-heading text-sm font-semibold uppercase tracking-[0.18em] text-primary">
              {t.app.name}
            </p>
            <h1 className="mt-2 text-3xl font-semibold tracking-tight text-foreground">
              {t.platform.title}
            </h1>
            <p className="mt-1 text-sm text-muted-foreground">
              {t.platform.subtitle}
            </p>
          </div>
          <LocaleSwitch
            locale={locale}
            paths={{ fr: '/fr/platform', ar: '/ar/platform' }}
            label={t.login.language}
          />
        </header>

        <PlatformConsole locale={locale} schools={schools} />
      </div>
    </main>
  )
}