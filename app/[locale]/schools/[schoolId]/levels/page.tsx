import { notFound, redirect } from 'next/navigation'
import { CYCLES, LEVELS_BY_CYCLE, type EducationCycle } from '@/lib/levels'
import { listMySchools, type Locale } from '@/lib/schools'
import { createSupabaseServerClient } from '@/lib/server/ssr'
import { cardClass, inputClass, labelClass } from '@/lib/ui'
import ar from '@/messages/ar.json'
import fr from '@/messages/fr.json'
import { ActionForm } from '../action-form'
import {
  addLevelAction,
  deleteLevelAction,
  initializeLevelsAction,
  toggleLevelAction,
} from '../actions'
import { SchoolShell } from '../school-shell'

const messages = { fr, ar }

export const instant = false

function resolveLocale(value: string): Locale {
  if (value === 'fr' || value === 'ar') return value
  notFound()
}

type LevelRow = {
  id: string
  cycle: EducationCycle
  label: string
  position: number
  is_active: boolean
}

export default async function LevelsPage({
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

  // Level management: direction + secretariat.
  const schools = await listMySchools(supabase)
  const school = schools.find((item) => item.id === schoolId)
  if (!school) notFound()
  const canManage =
    school.roles.includes('direction') || school.roles.includes('secretariat')
  if (!canManage) notFound()

  const { data: levelData, error: levelError } = await supabase
    .from('school_levels')
    .select('id, cycle, label, position, is_active')
    .eq('school_id', schoolId)
    .order('cycle')
    .order('position')
  if (levelError) throw levelError

  const levels = (levelData ?? []) as unknown as LevelRow[]
  const initialized = levels.length > 0

  const byCycle = new Map<EducationCycle, LevelRow[]>()
  for (const cycle of CYCLES) byCycle.set(cycle, [])
  for (const level of levels) byCycle.get(level.cycle)?.push(level)

  return (
    <SchoolShell locale={locale} schoolId={schoolId} active="levels">
      <div className="space-y-6">
        <header>
          <h2 className="text-xl font-semibold tracking-tight text-zinc-950 dark:text-white">
            {t.levels.title}
          </h2>
          <p className="mt-1 text-sm text-zinc-600 dark:text-zinc-400">
            {t.levels.subtitle}
          </p>
        </header>

        {!initialized ? (
          <section className={cardClass}>
            <h3 className="text-lg font-semibold text-zinc-950 dark:text-white">
              {t.levels.initialize.title}
            </h3>
            <p className="mt-2 text-sm text-zinc-600 dark:text-zinc-400">
              {t.levels.initialize.hint}
            </p>
            <div className="mt-4 space-y-3">
              {CYCLES.map((cycle) => (
                <div key={cycle}>
                  <p className="text-sm font-medium text-zinc-950 dark:text-white">
                    {t.cycles[cycle]}
                  </p>
                  <p className="text-sm text-zinc-500 dark:text-zinc-400">
                    {LEVELS_BY_CYCLE[cycle].join(' · ')}
                  </p>
                </div>
              ))}
            </div>
            <div className="mt-5 max-w-xs">
              <ActionForm
                action={initializeLevelsAction}
                submitLabel={t.levels.initialize.submit}
                pendingLabel={t.levels.initialize.pending}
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
                {t.levels.list.title}
              </h3>
              {CYCLES.map((cycle) => {
                const cycleLevels = byCycle.get(cycle) ?? []
                if (cycleLevels.length === 0) return null
                return (
                  <div key={cycle} className="mt-4">
                    <p className="text-sm font-semibold text-zinc-950 dark:text-white">
                      {t.cycles[cycle]}
                    </p>
                    <ul className="mt-1 divide-y divide-zinc-200 dark:divide-zinc-800">
                      {cycleLevels.map((level) => (
                        <li
                          key={level.id}
                          className="flex flex-wrap items-center justify-between gap-2 py-2"
                        >
                          <span className="text-sm text-zinc-800 dark:text-zinc-200">
                            {level.label}
                            {!level.is_active
                              ? ` · ${t.levels.inactive}`
                              : ''}
                          </span>
                          <div className="flex gap-2">
                            <div className="w-28 shrink-0">
                              <ActionForm
                                action={toggleLevelAction}
                                submitLabel={
                                  level.is_active
                                    ? t.levels.deactivate
                                    : t.levels.activate
                                }
                                pendingLabel={t.levels.updating}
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
                                  name="levelId"
                                  value={level.id}
                                />
                                <input
                                  type="hidden"
                                  name="isActive"
                                  value={String(level.is_active)}
                                />
                              </ActionForm>
                            </div>
                            <div className="w-28 shrink-0">
                              <ActionForm
                                action={deleteLevelAction}
                                submitLabel={t.levels.delete}
                                pendingLabel={t.levels.deleting}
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
                                  name="levelId"
                                  value={level.id}
                                />
                              </ActionForm>
                            </div>
                          </div>
                        </li>
                      ))}
                    </ul>
                  </div>
                )
              })}
            </section>

            <section className={cardClass}>
              <h3 className="text-lg font-semibold text-zinc-950 dark:text-white">
                {t.levels.add.title}
              </h3>
              <ActionForm
                action={addLevelAction}
                submitLabel={t.levels.add.submit}
                pendingLabel={t.levels.add.pending}
                errorMessages={t.errors}
                successMessages={t.success}
              >
                <input type="hidden" name="locale" value={locale} />
                <input type="hidden" name="schoolId" value={schoolId} />

                <div className="space-y-2">
                  <label htmlFor="level-cycle" className={labelClass}>
                    {t.levels.add.cycle}
                  </label>
                  <select
                    id="level-cycle"
                    name="cycle"
                    required
                    defaultValue=""
                    className={inputClass}
                  >
                    <option value="" disabled>
                      {t.select}
                    </option>
                    {CYCLES.map((cycle) => (
                      <option key={cycle} value={cycle}>
                        {t.cycles[cycle]}
                      </option>
                    ))}
                  </select>
                </div>

                <div className="space-y-2">
                  <label htmlFor="level-label" className={labelClass}>
                    {t.levels.add.label}
                  </label>
                  <input
                    id="level-label"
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