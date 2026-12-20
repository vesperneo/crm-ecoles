import { notFound, redirect } from 'next/navigation'
import { DEFAULT_MATERNELLE_COMPETENCIES } from '@/lib/maternelle'
import { listMySchools, type Locale } from '@/lib/schools'
import { createSupabaseServerClient } from '@/lib/server/ssr'
import { cardClass, inputClass, labelClass } from '@/lib/ui'
import ar from '@/messages/ar.json'
import fr from '@/messages/fr.json'
import { ActionForm } from '../action-form'
import {
  addMaternelleCompetencyAction,
  deleteMaternelleCompetencyAction,
  initializeMaternelleCompetenciesAction,
  toggleMaternelleCompetencyAction,
} from '../actions'
import { SchoolShell } from '../school-shell'

const messages = { fr, ar }

export const instant = false

function resolveLocale(value: string): Locale {
  if (value === 'fr' || value === 'ar') return value
  notFound()
}

type CompetencyRow = {
  id: string
  domain: string
  label: string
  position: number
  is_active: boolean
}

export default async function MaternellePage({
  params,
}: {
  params: Promise<{ locale: string; schoolId: string }>
}) {
  const { locale: rawLocale, schoolId } = await params
  const locale = resolveLocale(rawLocale)
  const t = messages[locale].admin

  const supabase = await createSupabaseServerClient()
  const {
    data: { user },
  } = await supabase.auth.getUser()
  if (!user) redirect(`/${locale}/login`)

  // Maternelle competencies management: direction + secretariat.
  const schools = await listMySchools(supabase)
  const school = schools.find((item) => item.id === schoolId)
  if (!school) notFound()
  const canManage =
    school.roles.includes('direction') || school.roles.includes('secretariat')
  if (!canManage) notFound()

  const { data, error } = await supabase
    .from('maternelle_competencies')
    .select('id, domain, label, position, is_active')
    .eq('school_id', schoolId)
    .order('domain')
    .order('position')
  if (error) throw error

  const competencies = (data ?? []) as unknown as CompetencyRow[]
  const initialized = competencies.length > 0

  const domains: string[] = []
  const byDomain = new Map<string, CompetencyRow[]>()
  for (const competency of competencies) {
    if (!byDomain.has(competency.domain)) {
      byDomain.set(competency.domain, [])
      domains.push(competency.domain)
    }
    byDomain.get(competency.domain)!.push(competency)
  }

  const defaultDomains: string[] = []
  const defaultsByDomain = new Map<string, string[]>()
  for (const competency of DEFAULT_MATERNELLE_COMPETENCIES) {
    if (!defaultsByDomain.has(competency.domain)) {
      defaultsByDomain.set(competency.domain, [])
      defaultDomains.push(competency.domain)
    }
    defaultsByDomain.get(competency.domain)!.push(competency.label)
  }

  return (
    <SchoolShell locale={locale} schoolId={schoolId} active="maternelle">
      <div className="space-y-6">
        <header>
          <h2 className="text-xl font-semibold tracking-tight text-zinc-950 dark:text-white">
            {t.maternelle.title}
          </h2>
          <p className="mt-1 text-sm text-zinc-600 dark:text-zinc-400">
            {t.maternelle.subtitle}
          </p>
        </header>

        {!initialized ? (
          <section className={cardClass}>
            <h3 className="text-lg font-semibold text-zinc-950 dark:text-white">
              {t.maternelle.initialize.title}
            </h3>
            <p className="mt-2 text-sm text-zinc-600 dark:text-zinc-400">
              {t.maternelle.initialize.hint}
            </p>
            <div className="mt-4 space-y-3">
              {defaultDomains.map((domain) => (
                <div key={domain}>
                  <p className="text-sm font-medium text-zinc-950 dark:text-white">
                    {domain}
                  </p>
                  <p className="text-sm text-zinc-500 dark:text-zinc-400">
                    {defaultsByDomain.get(domain)?.join(' · ')}
                  </p>
                </div>
              ))}
            </div>
            <div className="mt-5 max-w-xs">
              <ActionForm
                action={initializeMaternelleCompetenciesAction}
                submitLabel={t.maternelle.initialize.submit}
                pendingLabel={t.maternelle.initialize.pending}
                errorMessages={t.errors}
                successMessages={t.success}
              >
                <input type="hidden" name="locale" value={locale} />
                <input type="hidden" name="schoolId" value={schoolId} />
              </ActionForm>
            </div>
          </section>
        ) : (
          <div className="grid gap-6 lg:grid-cols-2">
            <section className={cardClass}>
              <h3 className="text-lg font-semibold text-zinc-950 dark:text-white">
                {t.maternelle.list.title}
              </h3>
              {domains.map((domain) => (
                <div key={domain} className="mt-4">
                  <p className="text-sm font-semibold text-zinc-950 dark:text-white">
                    {domain}
                  </p>
                  <ul className="mt-1 divide-y divide-zinc-200 dark:divide-zinc-800">
                    {(byDomain.get(domain) ?? []).map((competency) => (
                      <li
                        key={competency.id}
                        className="flex flex-wrap items-center justify-between gap-2 py-2"
                      >
                        <span className="text-sm text-zinc-800 dark:text-zinc-200">
                          {competency.label}
                          {!competency.is_active
                            ? ` · ${t.maternelle.inactive}`
                            : ''}
                        </span>
                        <div className="flex gap-2">
                          <div className="w-28 shrink-0">
                            <ActionForm
                              action={toggleMaternelleCompetencyAction}
                              submitLabel={
                                competency.is_active
                                  ? t.maternelle.deactivate
                                  : t.maternelle.activate
                              }
                              pendingLabel={t.maternelle.updating}
                              errorMessages={t.errors}
                              successMessages={t.success}
                            >
                              <input
                                type="hidden"
                                name="locale"
                                value={locale}
                              />
                              <input
                                type="hidden"
                                name="schoolId"
                                value={schoolId}
                              />
                              <input
                                type="hidden"
                                name="competencyId"
                                value={competency.id}
                              />
                              <input
                                type="hidden"
                                name="isActive"
                                value={String(competency.is_active)}
                              />
                            </ActionForm>
                          </div>
                          <div className="w-28 shrink-0">
                            <ActionForm
                              action={deleteMaternelleCompetencyAction}
                              submitLabel={t.maternelle.delete}
                              pendingLabel={t.maternelle.deleting}
                              errorMessages={t.errors}
                              successMessages={t.success}
                            >
                              <input
                                type="hidden"
                                name="locale"
                                value={locale}
                              />
                              <input
                                type="hidden"
                                name="schoolId"
                                value={schoolId}
                              />
                              <input
                                type="hidden"
                                name="competencyId"
                                value={competency.id}
                              />
                            </ActionForm>
                          </div>
                        </div>
                      </li>
                    ))}
                  </ul>
                </div>
              ))}
            </section>

            <section className={cardClass}>
              <h3 className="text-lg font-semibold text-zinc-950 dark:text-white">
                {t.maternelle.add.title}
              </h3>
              <ActionForm
                action={addMaternelleCompetencyAction}
                submitLabel={t.maternelle.add.submit}
                pendingLabel={t.maternelle.add.pending}
                errorMessages={t.errors}
                successMessages={t.success}
              >
                <input type="hidden" name="locale" value={locale} />
                <input type="hidden" name="schoolId" value={schoolId} />

                <div className="space-y-2">
                  <label htmlFor="maternelle-domain" className={labelClass}>
                    {t.maternelle.add.domain}
                  </label>
                  <input
                    id="maternelle-domain"
                    name="domain"
                    required
                    className={inputClass}
                  />
                </div>

                <div className="space-y-2">
                  <label htmlFor="maternelle-label" className={labelClass}>
                    {t.maternelle.add.label}
                  </label>
                  <input
                    id="maternelle-label"
                    name="label"
                    required
                    className={inputClass}
                  />
                </div>
              </ActionForm>
            </section>
          </div>
        )}
      </div>
    </SchoolShell>
  )
}