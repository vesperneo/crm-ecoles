import { notFound, redirect } from 'next/navigation'
import { pickEmbedded, type Locale } from '@/lib/schools'
import { createSupabaseServerClient } from '@/lib/server/ssr'
import { cardClass, inputClass, labelClass } from '@/lib/ui'
import ar from '@/messages/ar.json'
import fr from '@/messages/fr.json'
import { ActionForm } from '../action-form'
import {
  recordDisciplineIncidentAction,
  recordPointsAction,
  recordSanctionAction,
} from '../actions'
import { SchoolShell } from '../school-shell'

const messages = { fr, ar }

export const instant = false

function resolveLocale(value: string): Locale {
  if (value === 'fr' || value === 'ar') return value
  notFound()
}

type StudentEmbedded =
  | { first_name: string; last_name: string }
  | { first_name: string; last_name: string }[]
  | null

type StudentRow = { id: string; first_name: string; last_name: string }

type IncidentRow = {
  id: string
  academic_date: string
  category: string
  severity: string
  description: string | null
  students: StudentEmbedded
}

type SanctionRow = {
  id: string
  academic_date: string
  kind: string
  description: string | null
  students: StudentEmbedded
}

type PointRow = {
  id: string
  academic_date: string
  delta: number
  reason: string
  student_id: string
  students: StudentEmbedded
}

function studentName(embedded: StudentEmbedded): string | null {
  const student = pickEmbedded(embedded)
  return student ? `${student.last_name} ${student.first_name}` : null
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

function totalClass(total: number): string {
  if (total < 0) {
    return 'rounded-full bg-danger-soft px-3 py-1 text-xs font-medium text-danger-soft-foreground'
  }
  if (total > 0) {
    return 'rounded-full bg-success-soft px-3 py-1 text-xs font-medium text-success-soft-foreground'
  }
  return 'rounded-full bg-muted px-3 py-1 text-xs font-medium text-muted-foreground'
}

function signed(value: number): string {
  return value > 0 ? `+${value}` : String(value)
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

  const { data: sanctionData, error: sanctionError } = await supabase
    .from('discipline_sanctions')
    .select(
      'id, academic_date, kind, description, students(first_name, last_name)',
    )
    .eq('school_id', schoolId)
    .order('academic_date', { ascending: false })
    .limit(50)
  if (sanctionError) throw sanctionError

  const { data: pointData, error: pointError } = await supabase
    .from('discipline_points')
    .select(
      'id, academic_date, delta, reason, student_id, students(first_name, last_name)',
    )
    .eq('school_id', schoolId)
    .order('academic_date', { ascending: false })
    .limit(200)
  if (pointError) throw pointError

  const students = (studentData ?? []) as unknown as StudentRow[]
  const incidents = (incidentData ?? []) as unknown as IncidentRow[]
  const sanctions = (sanctionData ?? []) as unknown as SanctionRow[]
  const points = (pointData ?? []) as unknown as PointRow[]

  const pointTotals = new Map<
    string,
    { id: string; name: string; total: number }
  >()
  for (const point of points) {
    const fallback = students.find(
      (student) => student.id === point.student_id,
    )
    const name =
      studentName(point.students) ??
      (fallback
        ? `${fallback.last_name} ${fallback.first_name}`
        : point.student_id)
    const current = pointTotals.get(point.student_id)
    if (current) {
      current.total += point.delta
    } else {
      pointTotals.set(point.student_id, {
        id: point.student_id,
        name,
        total: point.delta,
      })
    }
  }
  const totals = [...pointTotals.values()].sort(
    (a, b) => a.total - b.total || a.name.localeCompare(b.name),
  )

  const sanctionsT = t.discipline.sanctions
  const pointsT = t.discipline.points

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
                {incidents.map((incident) => (
                  <li
                    key={incident.id}
                    className="py-3 first:pt-0 last:pb-0"
                  >
                    <div className="flex flex-wrap items-center justify-between gap-2">
                      <p className="font-medium text-foreground">
                        {studentName(incident.students) ?? '—'}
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
                ))}
              </ul>
            )}
          </section>

          <section className={cardClass}>
            <h3 className="text-lg font-semibold text-foreground">
              {sanctionsT.formTitle}
            </h3>
            <ActionForm
              action={recordSanctionAction}
              submitLabel={sanctionsT.submit}
              pendingLabel={sanctionsT.pending}
              errorMessages={t.errors}
              successMessages={t.success}
            >
              <input type="hidden" name="locale" value={locale} />
              <input type="hidden" name="schoolId" value={schoolId} />

              <div className="space-y-2">
                <label htmlFor="sanction-student" className={labelClass}>
                  {sanctionsT.student}
                </label>
                <select
                  id="sanction-student"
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
                  <label htmlFor="sanction-date" className={labelClass}>
                    {sanctionsT.date}
                  </label>
                  <input
                    id="sanction-date"
                    name="academicDate"
                    type="date"
                    required
                    className={inputClass}
                  />
                </div>
                <div className="space-y-2">
                  <label htmlFor="sanction-kind" className={labelClass}>
                    {sanctionsT.kind}
                  </label>
                  <input
                    id="sanction-kind"
                    name="kind"
                    type="text"
                    required
                    className={inputClass}
                  />
                </div>
              </div>

              <div className="space-y-2">
                <label htmlFor="sanction-description" className={labelClass}>
                  {sanctionsT.description}
                </label>
                <textarea
                  id="sanction-description"
                  name="description"
                  rows={2}
                  className={inputClass}
                />
              </div>
            </ActionForm>
          </section>

          <section className={cardClass}>
            <h3 className="text-lg font-semibold text-foreground">
              {sanctionsT.recentTitle}
            </h3>
            {sanctions.length === 0 ? (
              <p className="mt-3 text-sm text-muted-foreground">
                {sanctionsT.empty}
              </p>
            ) : (
              <ul className="mt-3 divide-y divide-border">
                {sanctions.map((sanction) => (
                  <li key={sanction.id} className="py-3 first:pt-0 last:pb-0">
                    <div className="flex flex-wrap items-center justify-between gap-2">
                      <p className="font-medium text-foreground">
                        {studentName(sanction.students) ?? '—'}
                        {` · ${sanction.kind}`}
                      </p>
                      <span className="rounded-full bg-muted px-3 py-1 text-xs font-medium text-muted-foreground">
                        {sanction.academic_date}
                      </span>
                    </div>
                    {sanction.description ? (
                      <p className="mt-1 text-sm text-muted-foreground">
                        {sanction.description}
                      </p>
                    ) : null}
                  </li>
                ))}
              </ul>
            )}
          </section>

          <section className={cardClass}>
            <h3 className="text-lg font-semibold text-foreground">
              {pointsT.formTitle}
            </h3>
            <ActionForm
              action={recordPointsAction}
              submitLabel={pointsT.submit}
              pendingLabel={pointsT.pending}
              errorMessages={t.errors}
              successMessages={t.success}
            >
              <input type="hidden" name="locale" value={locale} />
              <input type="hidden" name="schoolId" value={schoolId} />

              <div className="space-y-2">
                <label htmlFor="points-student" className={labelClass}>
                  {pointsT.student}
                </label>
                <select
                  id="points-student"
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
                  <label htmlFor="points-date" className={labelClass}>
                    {pointsT.date}
                  </label>
                  <input
                    id="points-date"
                    name="academicDate"
                    type="date"
                    required
                    className={inputClass}
                  />
                </div>
                <div className="space-y-2">
                  <label htmlFor="points-delta" className={labelClass}>
                    {pointsT.delta}
                  </label>
                  <input
                    id="points-delta"
                    name="delta"
                    type="number"
                    min={-20}
                    max={20}
                    step={1}
                    required
                    className={inputClass}
                  />
                  <p className="text-xs text-muted-foreground">
                    {pointsT.deltaHint}
                  </p>
                </div>
              </div>

              <div className="space-y-2">
                <label htmlFor="points-reason" className={labelClass}>
                  {pointsT.reason}
                </label>
                <input
                  id="points-reason"
                  name="reason"
                  type="text"
                  required
                  className={inputClass}
                />
              </div>
            </ActionForm>
          </section>

          <section className={cardClass}>
            <h3 className="text-lg font-semibold text-foreground">
              {pointsT.summaryTitle}
            </h3>
            {totals.length === 0 ? (
              <p className="mt-3 text-sm text-muted-foreground">
                {pointsT.empty}
              </p>
            ) : (
              <>
                <ul className="mt-3 divide-y divide-border">
                  {totals.map((entry) => (
                    <li
                      key={entry.id}
                      className="flex flex-wrap items-center justify-between gap-2 py-3 first:pt-0 last:pb-0"
                    >
                      <span className="font-medium text-foreground">
                        {entry.name}
                      </span>
                      <span className={totalClass(entry.total)}>
                        {signed(entry.total)}
                      </span>
                    </li>
                  ))}
                </ul>
                <h4 className="mt-5 text-sm font-semibold text-foreground">
                  {pointsT.recentTitle}
                </h4>
                <ul className="mt-2 divide-y divide-border">
                  {points.slice(0, 20).map((point) => (
                    <li key={point.id} className="py-2 text-sm">
                      <div className="flex flex-wrap items-center justify-between gap-2">
                        <span className="text-foreground">
                          {studentName(point.students) ?? '—'}
                          {` · ${point.reason}`}
                        </span>
                        <span
                          className={
                            point.delta < 0
                              ? 'rounded-full bg-danger-soft px-2 py-0.5 text-xs font-medium text-danger-soft-foreground'
                              : 'rounded-full bg-success-soft px-2 py-0.5 text-xs font-medium text-success-soft-foreground'
                          }
                        >
                          {signed(point.delta)}
                        </span>
                      </div>
                      <p className="mt-0.5 text-xs text-muted-foreground">
                        {point.academic_date}
                      </p>
                    </li>
                  ))}
                </ul>
              </>
            )}
          </section>
        </div>
      </div>
    </SchoolShell>
  )
}
