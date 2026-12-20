import { notFound, redirect } from 'next/navigation'
import { CYCLES, type EducationCycle } from '@/lib/levels'
import type { Locale } from '@/lib/schools'
import { listSchoolLevels } from '@/lib/server/school-levels'
import { createSupabaseServerClient } from '@/lib/server/ssr'
import { cardClass, inputClass, labelClass } from '@/lib/ui'
import ar from '@/messages/ar.json'
import fr from '@/messages/fr.json'
import { ActionForm } from '../action-form'
import { convertLeadAction, createLeadAction } from '../actions'
import { SchoolShell } from '../school-shell'

const messages = { fr, ar }

export const instant = false

function resolveLocale(value: string): Locale {
  if (value === 'fr' || value === 'ar') return value
  notFound()
}

type LeadRow = {
  id: string
  first_name: string
  last_name: string
  email: string
  phone: string | null
  desired_cycle: EducationCycle
  desired_level: string
  status: string
  notes: string | null
  created_at: string
}

function statusBadgeClass(status: string): string {
  if (status === 'enrolled') {
    return 'rounded-full bg-emerald-50 px-3 py-1 text-xs font-medium text-emerald-800 dark:bg-emerald-950/60 dark:text-emerald-300'
  }
  if (status === 'lost') {
    return 'rounded-full bg-red-50 px-3 py-1 text-xs font-medium text-red-700 dark:bg-red-950/60 dark:text-red-300'
  }
  return 'rounded-full bg-zinc-100 px-3 py-1 text-xs font-medium text-zinc-600 dark:bg-zinc-800 dark:text-zinc-300'
}

export default async function AdmissionsPage({
  params,
}: {
  params: Promise<{ locale: string; schoolId: string }>
}) {
  const { locale: rawLocale, schoolId } = await params
  const locale = resolveLocale(rawLocale)
  const t = messages[locale].admin
  const leadStatuses = t.admissions.list.statuses as Record<string, string>

  const supabase = await createSupabaseServerClient()
  const {
    data: { user },
  } = await supabase.auth.getUser()
  if (!user) redirect(`/${locale}/login`)

  const levelCatalog = await listSchoolLevels(schoolId, supabase)

  const { data: leadData, error: leadError } = await supabase
    .from('leads')
    .select(
      'id, first_name, last_name, email, phone, desired_cycle, desired_level, status, notes, created_at',
    )
    .eq('school_id', schoolId)
    .order('created_at', { ascending: false })
  if (leadError) throw leadError

  const leads = (leadData ?? []) as unknown as LeadRow[]

  return (
    <SchoolShell locale={locale} schoolId={schoolId} active="admissions">
      <div className="space-y-6">
        <header>
          <h2 className="text-xl font-semibold tracking-tight text-zinc-950 dark:text-white">
            {t.admissions.title}
          </h2>
          <p className="mt-1 text-sm text-zinc-600 dark:text-zinc-400">
            {t.admissions.subtitle}
          </p>
        </header>

        <section className={cardClass}>
          {leads.length === 0 ? (
            <p className="text-sm text-zinc-500 dark:text-zinc-400">
              {t.admissions.empty}
            </p>
          ) : (
            <ul className="divide-y divide-zinc-200 dark:divide-zinc-800">
              {leads.map((lead) => (
                <li
                  key={lead.id}
                  className="flex flex-wrap items-start justify-between gap-4 py-4 first:pt-0 last:pb-0"
                >
                  <div className="min-w-0">
                    <div className="flex flex-wrap items-center gap-2">
                      <p className="font-medium text-zinc-950 dark:text-white">
                        {lead.last_name} {lead.first_name}
                      </p>
                      <span className={statusBadgeClass(lead.status)}>
                        {leadStatuses[lead.status] ?? lead.status}
                      </span>
                    </div>
                    <p className="mt-1 text-sm text-zinc-500 dark:text-zinc-400">
                      {lead.email}
                      {lead.phone ? ` · ${lead.phone}` : ''}
                    </p>
                    <p className="mt-1 text-sm text-zinc-500 dark:text-zinc-400">
                      {t.admissions.list.desired} : {t.cycles[lead.desired_cycle]}{' '}
                      · {lead.desired_level}
                    </p>
                    {lead.notes ? (
                      <p className="mt-1 text-sm text-zinc-500 dark:text-zinc-400">
                        {t.admissions.list.notes} : {lead.notes}
                      </p>
                    ) : null}
                  </div>

                  {lead.status !== 'enrolled' ? (
                    <div className="w-full sm:w-56">
                      <ActionForm
                        action={convertLeadAction}
                        submitLabel={t.admissions.list.convert}
                        pendingLabel={t.admissions.list.converting}
                        errorMessages={t.errors}
                        successMessages={t.success}
                      >
                        <input type="hidden" name="locale" value={locale} />
                        <input type="hidden" name="schoolId" value={schoolId} />
                        <input
                          type="hidden"
                          name="leadId"
                          value={lead.id}
                        />
                      </ActionForm>
                    </div>
                  ) : null}
                </li>
              ))}
            </ul>
          )}
        </section>

        <section className={cardClass}>
          <h3 className="text-lg font-semibold text-zinc-950 dark:text-white">
            {t.admissions.create.title}
          </h3>
          <ActionForm
            action={createLeadAction}
            submitLabel={t.admissions.create.submit}
            pendingLabel={t.admissions.create.pending}
            errorMessages={t.errors}
            successMessages={t.success}
          >
            <input type="hidden" name="locale" value={locale} />
            <input type="hidden" name="schoolId" value={schoolId} />

            <div className="grid gap-4 sm:grid-cols-2">
              <div className="space-y-2">
                <label htmlFor="lead-first-name" className={labelClass}>
                  {t.admissions.create.firstName}
                </label>
                <input
                  id="lead-first-name"
                  name="firstName"
                  required
                  className={inputClass}
                />
              </div>
              <div className="space-y-2">
                <label htmlFor="lead-last-name" className={labelClass}>
                  {t.admissions.create.lastName}
                </label>
                <input
                  id="lead-last-name"
                  name="lastName"
                  required
                  className={inputClass}
                />
              </div>
            </div>

            <div className="grid gap-4 sm:grid-cols-2">
              <div className="space-y-2">
                <label htmlFor="lead-email" className={labelClass}>
                  {t.admissions.create.email}
                </label>
                <input
                  id="lead-email"
                  name="email"
                  type="email"
                  required
                  className={inputClass}
                />
              </div>
              <div className="space-y-2">
                <label htmlFor="lead-phone" className={labelClass}>
                  {t.admissions.create.phone}
                </label>
                <input
                  id="lead-phone"
                  name="phone"
                  type="tel"
                  className={inputClass}
                />
              </div>
            </div>

            <div className="space-y-2">
              <label htmlFor="lead-level" className={labelClass}>
                {t.admissions.create.level}
              </label>
              <select
                id="lead-level"
                name="level"
                required
                defaultValue=""
                className={inputClass}
              >
                <option value="" disabled>
                  {t.select}
                </option>
                {CYCLES.map((cycle) => (
                  <optgroup key={cycle} label={t.cycles[cycle]}>
                    {levelCatalog[cycle].map((level) => (
                      <option key={level} value={level}>
                        {level}
                      </option>
                    ))}
                  </optgroup>
                ))}
              </select>
            </div>

            <div className="space-y-2">
              <label htmlFor="lead-notes" className={labelClass}>
                {t.admissions.create.notes}
              </label>
              <textarea
                id="lead-notes"
                name="notes"
                rows={3}
                className={inputClass}
              />
            </div>
          </ActionForm>
        </section>
      </div>
    </SchoolShell>
  )
}