import { notFound, redirect } from 'next/navigation'
import { direction, type Locale } from '@/lib/schools'
import { createSupabaseServerClient } from '@/lib/server/ssr'
import { cardClass, inputClass, labelClass } from '@/lib/ui'
import ar from '@/messages/ar.json'
import fr from '@/messages/fr.json'
import { ActionForm } from '../schools/[schoolId]/action-form'
import {
  createSchoolAction,
  setSchoolStatusAction,
  setSubscriptionAction,
} from './actions'

const messages = { fr, ar }

export const instant = false

function resolveLocale(value: string): Locale {
  if (value === 'fr' || value === 'ar') return value
  notFound()
}

type SchoolRow = {
  id: string
  name: string
  status: string
  created_at: string
}

type SubscriptionRow = {
  school_id: string
  plan: string
  starts_on: string | null
  ends_on: string | null
  amount: number | null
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
  const platformStatuses = t.platform.schools.status as Record<string, string>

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

  const schools = (schoolData ?? []) as unknown as SchoolRow[]
  const subscriptions =
    (subscriptionData ?? []) as unknown as SubscriptionRow[]
  const subscriptionBySchool = new Map(
    subscriptions.map((subscription) => [subscription.school_id, subscription]),
  )

  const errorMessages = { ...t.admin.errors, ...t.platform.errors }
  const successMessages = {
    ...t.admin.success,
    ...t.platform.success,
  }

  return (
    <main
      dir={direction(locale)}
      lang={locale}
      className="min-h-screen bg-zinc-50 px-6 py-10 dark:bg-black"
    >
      <div className="mx-auto w-full max-w-5xl space-y-6">
        <header>
          <p className="text-sm font-semibold uppercase tracking-[0.2em] text-emerald-700 dark:text-emerald-400">
            {t.app.name}
          </p>
          <h1 className="mt-2 text-3xl font-semibold tracking-tight text-zinc-950 dark:text-white">
            {t.platform.title}
          </h1>
          <p className="mt-1 text-sm text-zinc-600 dark:text-zinc-400">
            {t.platform.subtitle}
          </p>
        </header>

        <section className={cardClass}>
          <h2 className="text-lg font-semibold text-zinc-950 dark:text-white">
            {t.platform.schools.title}
          </h2>
          {schools.length === 0 ? (
            <p className="mt-3 text-sm text-zinc-500 dark:text-zinc-400">
              {t.platform.schools.empty}
            </p>
          ) : (
            <ul className="mt-3 divide-y divide-zinc-200 dark:divide-zinc-800">
              {schools.map((school) => {
                const subscription = subscriptionBySchool.get(school.id)
                const active = school.status === 'active'
                return (
                  <li
                    key={school.id}
                    className="flex flex-wrap items-start justify-between gap-3 py-4 first:pt-0 last:pb-0"
                  >
                    <div>
                      <p className="font-medium text-zinc-950 dark:text-white">
                        {school.name}
                      </p>
                      <p className="mt-1 text-sm text-zinc-500 dark:text-zinc-400">
                        {t.platform.schools.created} :{' '}
                        {school.created_at.slice(0, 10)}
                      </p>
                      <p className="mt-1 text-sm text-zinc-500 dark:text-zinc-400">
                        {subscription
                          ? `${subscription.plan} · ${
                              subscription.starts_on ?? '…'
                            } → ${subscription.ends_on ?? '…'}${
                              subscription.amount != null
                                ? ` · ${subscription.amount}`
                                : ''
                            }`
                          : t.platform.schools.noSubscription}
                      </p>
                    </div>
                    <div className="flex items-center gap-2">
                      <span
                        className={
                          active
                            ? 'rounded-full bg-emerald-50 px-3 py-1 text-xs font-medium text-emerald-800 dark:bg-emerald-950/60 dark:text-emerald-300'
                            : 'rounded-full bg-red-50 px-3 py-1 text-xs font-medium text-red-700 dark:bg-red-950/60 dark:text-red-300'
                        }
                      >
                        {platformStatuses[school.status] ?? school.status}
                      </span>
                      <div className="w-36">
                        <ActionForm
                          action={setSchoolStatusAction}
                          submitLabel={
                            active
                              ? t.platform.schools.suspend
                              : t.platform.schools.enable
                          }
                          pendingLabel={
                            active
                              ? t.platform.schools.suspendPending
                              : t.platform.schools.enablingPending
                          }
                          errorMessages={errorMessages}
                          successMessages={successMessages}
                        >
                          <input
                            type="hidden"
                            name="locale"
                            value={locale}
                          />
                          <input
                            type="hidden"
                            name="schoolId"
                            value={school.id}
                          />
                          <input
                            type="hidden"
                            name="status"
                            value={active ? 'suspended' : 'active'}
                          />
                        </ActionForm>
                      </div>
                    </div>
                  </li>
                )
              })}
            </ul>
          )}
        </section>

        <div className="grid gap-6 lg:grid-cols-2">
          <section className={cardClass}>
            <h2 className="text-lg font-semibold text-zinc-950 dark:text-white">
              {t.platform.create.title}
            </h2>
            <ActionForm
              action={createSchoolAction}
              submitLabel={t.platform.create.submit}
              pendingLabel={t.platform.create.pending}
              errorMessages={errorMessages}
              successMessages={successMessages}
            >
              <input type="hidden" name="locale" value={locale} />
              <div className="space-y-2">
                <label
                  htmlFor="platform-school-name"
                  className={labelClass}
                >
                  {t.platform.create.name}
                </label>
                <input
                  id="platform-school-name"
                  name="name"
                  required
                  className={inputClass}
                />
              </div>
            </ActionForm>
          </section>

          <section className={cardClass}>
            <h2 className="text-lg font-semibold text-zinc-950 dark:text-white">
              {t.platform.subscription.title}
            </h2>
            <ActionForm
              action={setSubscriptionAction}
              submitLabel={t.platform.subscription.submit}
              pendingLabel={t.platform.subscription.pending}
              errorMessages={errorMessages}
              successMessages={successMessages}
            >
              <input type="hidden" name="locale" value={locale} />

              <div className="space-y-2">
                <label
                  htmlFor="platform-subscription-school"
                  className={labelClass}
                >
                  {t.platform.subscription.school}
                </label>
                <select
                  id="platform-subscription-school"
                  name="schoolId"
                  required
                  defaultValue=""
                  className={inputClass}
                >
                  <option value="" disabled>
                    {t.admin.select}
                  </option>
                  {schools.map((school) => (
                    <option key={school.id} value={school.id}>
                      {school.name}
                    </option>
                  ))}
                </select>
              </div>

              <div className="space-y-2">
                <label
                  htmlFor="platform-subscription-plan"
                  className={labelClass}
                >
                  {t.platform.subscription.plan}
                </label>
                <input
                  id="platform-subscription-plan"
                  name="plan"
                  required
                  className={inputClass}
                />
              </div>

              <div className="grid gap-4 sm:grid-cols-2">
                <div className="space-y-2">
                  <label
                    htmlFor="platform-subscription-starts"
                    className={labelClass}
                  >
                    {t.platform.subscription.startsOn}
                  </label>
                  <input
                    id="platform-subscription-starts"
                    name="startsOn"
                    type="date"
                    className={inputClass}
                  />
                </div>
                <div className="space-y-2">
                  <label
                    htmlFor="platform-subscription-ends"
                    className={labelClass}
                  >
                    {t.platform.subscription.endsOn}
                  </label>
                  <input
                    id="platform-subscription-ends"
                    name="endsOn"
                    type="date"
                    className={inputClass}
                  />
                </div>
              </div>

              <div className="grid gap-4 sm:grid-cols-2">
                <div className="space-y-2">
                  <label
                    htmlFor="platform-subscription-amount"
                    className={labelClass}
                  >
                    {t.platform.subscription.amount}
                  </label>
                  <input
                    id="platform-subscription-amount"
                    name="amount"
                    type="number"
                    step="0.01"
                    min="0.01"
                    max="99999999.99"
                    className={inputClass}
                  />
                </div>
                <div className="space-y-2">
                  <label
                    htmlFor="platform-subscription-notes"
                    className={labelClass}
                  >
                    {t.platform.subscription.notes}
                  </label>
                  <input
                    id="platform-subscription-notes"
                    name="notes"
                    className={inputClass}
                  />
                </div>
              </div>
            </ActionForm>
          </section>
        </div>
      </div>
    </main>
  )
}