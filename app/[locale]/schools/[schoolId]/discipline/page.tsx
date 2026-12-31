import { notFound, redirect } from 'next/navigation'
import { pickEmbedded, type Locale } from '@/lib/schools'
import { createSupabaseServerClient } from '@/lib/server/ssr'
import { cardClass, inputClass, labelClass } from '@/lib/ui'
import ar from '@/messages/ar.json'
import fr from '@/messages/fr.json'
import { ActionForm } from '../action-form'
import { recordDisciplineIncidentAction } from '../actions'
import { SchoolShell } from '../school-shell'

const messages = { fr, ar }

export const instant = false

function resolveLocale(value: string): Locale {
  if (value === 'fr' || value === 'ar') return value
  notFound()
}

type StudentRow = { id: string; first_name: string; last_name: string }

type IncidentRow = {
  id: string
  academic_date: string
  category: string
  severity: string
  description: string | null
  students:
    | { first_name: string; last_name: string }
    | { first_name: string; last_name: string }[]
    | null
}

function severityClass(severity: string): string {
  if (severity === 'grave') {
    return 'rounded-full bg-danger-soft px-3 py-1 text-xs font-medium text-danger-soft-foreground'
  }
  if (severity === 'moyenne') {
    return 'rounded-full bg-accent-soft px-3 py-1 text-xs font-medium text-accent-soft-foreground'
  }
  return 'rounded-full bg-muted px-3 py-1 text-xs font-medium text-muted-foreground'
}

export default async function DisciplinePage({
  params,
}: {
  params: Promise<{ locale: string; schoolId: string }>
}) {
  const { locale: rawLocale, schoolId } = await params
  const locale = resolveLocale(rawLocale)
  const t = messages[locale].admin
  const severities = t.discipline.severity as Record<string, string>

  const supabase = await createSupabaseServerClient()
  const {
    data: { user },
  } = await supabase.auth.getUser()
  if (!user) redirect(`/${locale}/login`)

  const { data: studentData, error: studentError } = await supabase
    .from('students')
    .select('id, first_name, last_name')
    .eq('school_id', schoolId)
    .order('last_name')
    .order('first_name')
  if (studentError) throw studentError

  const { data: incidentData, error: incidentError } = await supabase
    .from('discipline_incidents')
    .select(
      'id, academic_date, category, severity, description, students(first_name, last_name)',
    )
    .eq('school_id', schoolId)
    .order('academic_date', { ascending: false })
    .limit(50)
  if (incidentError) throw incidentError

  const students = (studentData ?? []) as unknown as StudentRow[]
  const incidents = (incidentData ?? []) as unknown as IncidentRow[]

  return (
    <SchoolShell locale={locale} schoolId={schoolId} active="discipline">
      <div className="space-y-6">
        <header>
          <h2 className="text-xl font-semibold tracking-tight text-foreground">
            {t.discipline.title}
          </h2>
          <p className="mt-1 text-sm text-muted-foreground">
            {t.discipline.subtitle}
          </p>
        </header>

        <div className="grid gap-6 lg:grid-cols-2">
          <section className={cardClass}>
            <h3 className="text-lg font-semibold text-foreground">
              {t.discipline.form.title}
            </h3>
            <ActionForm
              action={recordDisciplineIncidentAction}
              submitLabel={t.discipline.form.submit}
              pendingLabel={t.discipline.form.pending}
              errorMessages={t.errors}
              successMessages={t.success}
            >
              <input type="hidden" name="locale" value={locale} />
              <input type="hidden" name="schoolId" value={schoolId} />

              <div className="space-y-2">
                <label htmlFor="discipline-student" className={labelClass}>
                  {t.discipline.form.student}
                </label>
                <select
                  id="discipline-student"
                  name="studentId"
                  required
                  defaultValue=""
                  className={inputClass}
                >
                  <option value="" disabled>
                    {t.select}
                  </option>
                  {students.map((student) => (
                    <option key={student.id} value={student.id}>
                      {student.last_name} {student.first_name}
                    </option>
                  ))}
                </select>
              </div>

              <div className="grid gap-4 sm:grid-cols-2">
                <div className="space-y-2">
                  <label htmlFor="discipline-date" className={labelClass}>
                    {t.discipline.form.date}
                  </label>
                  <input
                    id="discipline-date"
                    name="academicDate"
                    type="date"
                    required
                    className={inputClass}
                  />
                </div>
                <div className="space-y-2">
                  <label htmlFor="discipline-severity" className={labelClass}>
                    {t.discipline.form.severity}
                  </label>
                  <select
                    id="discipline-severity"
                    name="severity"
                    defaultValue="faible"
                    className={inputClass}
                  >
                    <option value="faible">{severities.faible}</option>
                    <option value="moyenne">{severities.moyenne}</option>
                    <option value="grave">{severities.grave}</option>
                  </select>
                </div>
              </div>

              <div className="space-y-2">
                <label htmlFor="discipline-category" className={labelClass}>
                  {t.discipline.form.category}
                </label>
                <input
                  id="discipline-category"
                  name="category"
                  type="text"
                  required
                  className={inputClass}
                />
              </div>

              <div className="space-y-2">
                <label
                  htmlFor="discipline-description"
                  className={labelClass}
                >
                  {t.discipline.form.description}
                </label>
                <textarea
                  id="discipline-description"
                  name="description"
                  rows={3}
                  className={inputClass}
                />
              </div>
            </ActionForm>
          </section>

          <section className={cardClass}>
            <h3 className="text-lg font-semibold text-foreground">
              {t.discipline.recent.title}
            </h3>
            {incidents.length === 0 ? (
              <p className="mt-3 text-sm text-muted-foreground">
                {t.discipline.recent.empty}
              </p>
            ) : (
              <ul className="mt-3 divide-y divide-border">
                {incidents.map((incident) => {
                  const student = pickEmbedded(incident.students)
                  return (
                    <li
                      key={incident.id}
                      className="py-3 first:pt-0 last:pb-0"
                    >
                      <div className="flex flex-wrap items-center justify-between gap-2">
                        <p className="font-medium text-foreground">
                          {student
                            ? `${student.last_name} ${student.first_name}`
                            : '—'}
                          {` · ${incident.category}`}
                        </p>
                        <span className={severityClass(incident.severity)}>
                          {severities[incident.severity] ?? incident.severity}
                        </span>
                      </div>
                      <p className="mt-1 text-sm text-muted-foreground">
                        {incident.academic_date}
                      </p>
                      {incident.description ? (
                        <p className="mt-1 text-sm text-muted-foreground">
                          {incident.description}
                        </p>
                      ) : null}
                    </li>
                  )
                })}
              </ul>
            )}
          </section>
        </div>
      </div>
    </SchoolShell>
  )
}