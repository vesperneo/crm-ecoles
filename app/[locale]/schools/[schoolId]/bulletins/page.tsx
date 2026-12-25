import Link from 'next/link'
import { notFound, redirect } from 'next/navigation'
import type { Locale } from '@/lib/schools'
import {
  getBulletinSummary,
  getMaternelleBulletinSummary,
  type MaternelleCompetencyRow,
} from '@/lib/server/bulletins'
import { createSupabaseServerClient } from '@/lib/server/ssr'
import { cardClass, inputClass, labelClass } from '@/lib/ui'
import ar from '@/messages/ar.json'
import fr from '@/messages/fr.json'
import { ActionForm } from '../action-form'
import { generateBulletinAction, validateBulletinAction } from '../actions'
import { SchoolShell } from '../school-shell'

const messages = { fr, ar }

export const instant = false

function resolveLocale(value: string): Locale {
  if (value === 'fr' || value === 'ar') return value
  notFound()
}

type YearRow = { id: string; label: string }

type StudentRow = { id: string; first_name: string; last_name: string }

type BulletinRow = {
  id: string
  student_id: string
  academic_year_id: string
  term: number
  status: string
  students:
    | { first_name: string; last_name: string; cycle: string }
    | { first_name: string; last_name: string; cycle: string }[]
    | null
}

type BulletinDetail =
  | {
      bulletin: BulletinRow
      kind: 'grades'
      summary: Awaited<ReturnType<typeof getBulletinSummary>>
    }
  | {
      bulletin: BulletinRow
      kind: 'maternelle'
      summary: Awaited<ReturnType<typeof getMaternelleBulletinSummary>>
    }

function termLabel(
  terms: { '1': string; '2': string },
  term: number,
): string {
  if (term === 1) return terms['1']
  if (term === 2) return terms['2']
  return String(term)
}

function studentOf(bulletin: BulletinRow) {
  return Array.isArray(bulletin.students)
    ? bulletin.students[0]
    : bulletin.students
}

/**
 * Groups competency rows by domain, preserving catalog order (the query is
 * ordered by domain, then position — same-domain rows are contiguous).
 */
function groupByDomain(
  rows: MaternelleCompetencyRow[],
): { domain: string; rows: MaternelleCompetencyRow[] }[] {
  const groups: { domain: string; rows: MaternelleCompetencyRow[] }[] = []
  for (const row of rows) {
    const last = groups[groups.length - 1]
    if (last && last.domain === row.domain) last.rows.push(row)
    else groups.push({ domain: row.domain, rows: [row] })
  }
  return groups
}

/** Acquisition-level badge for the maternelle bulletin (lot 11d). */
function LevelBadge({
  level,
  labels,
  notAssessedLabel,
}: {
  level: string | null
  labels: Record<string, string>
  notAssessedLabel: string
}) {
  const base = 'rounded-full px-3 py-1 text-xs font-medium'
  if (level === null) {
    return (
      <span
        className={`${base} bg-zinc-100 text-zinc-500 dark:bg-zinc-800 dark:text-zinc-400`}
      >
        {notAssessedLabel}
      </span>
    )
  }
  const className =
    level === 'a'
      ? `${base} bg-emerald-50 text-emerald-800 dark:bg-emerald-950/60 dark:text-emerald-300`
      : level === 'eca'
        ? `${base} bg-amber-50 text-amber-800 dark:bg-amber-950/60 dark:text-amber-300`
        : `${base} bg-zinc-100 text-zinc-600 dark:bg-zinc-800 dark:text-zinc-300`
  return <span className={className}>{labels[level] ?? level}</span>
}

export default async function BulletinsPage({
  params,
  searchParams,
}: {
  params: Promise<{ locale: string; schoolId: string }>
  searchParams: Promise<{ [key: string]: string | string[] | undefined }>
}) {
  const { locale: rawLocale, schoolId } = await params
  const { view } = await searchParams
  const viewId = typeof view === 'string' && view ? view : null
  const locale = resolveLocale(rawLocale)
  const t = messages[locale].admin
  const bulletinStatuses = t.bulletins.list.statuses as Record<string, string>

  const supabase = await createSupabaseServerClient()
  const {
    data: { user },
  } = await supabase.auth.getUser()
  if (!user) redirect(`/${locale}/login`)

  const { data: yearData, error: yearError } = await supabase
    .from('academic_years')
    .select('id, label')
    .eq('school_id', schoolId)
    .order('label')
  if (yearError) throw yearError

  const { data: studentData, error: studentError } = await supabase
    .from('students')
    .select('id, first_name, last_name')
    .eq('school_id', schoolId)
    .order('last_name')
    .order('first_name')
  if (studentError) throw studentError

  const { data: bulletinData, error: bulletinError } = await supabase
    .from('bulletins')
    .select(
      'id, student_id, academic_year_id, term, status, students(first_name, last_name, cycle)',
    )
    .eq('school_id', schoolId)
    .order('created_at', { ascending: false })
    .limit(50)
  if (bulletinError) throw bulletinError

  const years = (yearData ?? []) as unknown as YearRow[]
  const students = (studentData ?? []) as unknown as StudentRow[]
  const bulletins = (bulletinData ?? []) as unknown as BulletinRow[]

  let detail: BulletinDetail | null = null

  if (viewId) {
    const { data: detailData, error: detailError } = await supabase
      .from('bulletins')
      .select(
        'id, student_id, academic_year_id, term, status, students(first_name, last_name, cycle)',
      )
      .eq('id', viewId)
      .eq('school_id', schoolId)
      .maybeSingle()
    if (detailError) throw detailError
    if (!detailData) notFound()

    const bulletin = detailData as unknown as BulletinRow
    // Maternelle students are assessed by competency levels, not /20 grades
    // (ADR lot 11) — their bulletin summary is rendered differently.
    detail =
      studentOf(bulletin)?.cycle === 'maternelle'
        ? {
            bulletin,
            kind: 'maternelle',
            summary: await getMaternelleBulletinSummary(
              user.id,
              schoolId,
              bulletin.student_id,
              bulletin.academic_year_id,
              bulletin.term,
            ),
          }
        : {
            bulletin,
            kind: 'grades',
            summary: await getBulletinSummary(
              user.id,
              schoolId,
              bulletin.student_id,
              bulletin.academic_year_id,
              bulletin.term,
            ),
          }
  }

  const yearLabel = (yearId: string): string =>
    years.find((candidate) => candidate.id === yearId)?.label ?? '—'

  const studentName = (bulletin: BulletinRow): string => {
    const student = studentOf(bulletin)
    return student ? `${student.last_name} ${student.first_name}` : '—'
  }

  return (
    <SchoolShell locale={locale} schoolId={schoolId} active="bulletins">
      <div className="space-y-6">
        <header>
          <h2 className="text-xl font-semibold tracking-tight text-zinc-950 dark:text-white">
            {t.bulletins.title}
          </h2>
          <p className="mt-1 text-sm text-zinc-600 dark:text-zinc-400">
            {t.bulletins.subtitle}
          </p>
        </header>

        {detail ? (
          <section className={cardClass}>
            <Link
              href={`/${locale}/schools/${schoolId}/bulletins`}
              className="text-sm font-medium text-emerald-700 transition hover:text-emerald-800 dark:text-emerald-400"
            >
              {t.bulletins.detail.back}
            </Link>
            <div className="mt-3 flex flex-wrap items-center justify-between gap-3">
              <div>
                <h3 className="text-lg font-semibold text-zinc-950 dark:text-white">
                  {studentName(detail.bulletin)}
                </h3>
                <p className="text-sm text-zinc-500 dark:text-zinc-400">
                  {yearLabel(detail.bulletin.academic_year_id)} ·{' '}
                  {termLabel(t.bulletins.terms, detail.bulletin.term)}
                </p>
              </div>
              <span
                className={
                  detail.bulletin.status === 'validated'
                    ? 'rounded-full bg-emerald-50 px-3 py-1 text-xs font-medium text-emerald-800 dark:bg-emerald-950/60 dark:text-emerald-300'
                    : 'rounded-full bg-zinc-100 px-3 py-1 text-xs font-medium text-zinc-600 dark:bg-zinc-800 dark:text-zinc-300'
                }
              >
                {bulletinStatuses[detail.bulletin.status] ??
                  detail.bulletin.status}
              </span>
            </div>

            {detail.kind === 'maternelle' ? (
              <>
                {detail.summary.competencies.length > 0 ? (
                  <div className="mt-5 space-y-5">
                    {groupByDomain(detail.summary.competencies).map(
                      (group) => (
                        <div key={group.domain}>
                          <h4 className="text-sm font-medium text-zinc-500 dark:text-zinc-400">
                            {group.domain}
                          </h4>
                          <table className="mt-1 w-full text-sm">
                            <tbody className="divide-y divide-zinc-100 dark:divide-zinc-900">
                              {group.rows.map((row) => (
                                <tr key={row.competencyId}>
                                  <td className="py-2 text-zinc-800 dark:text-zinc-200">
                                    {row.label}
                                  </td>
                                  <td className="py-2 text-end">
                                    <LevelBadge
                                      level={row.level}
                                      labels={
                                        t.bulletins.detail.maternelle.levels
                                      }
                                      notAssessedLabel={
                                        t.bulletins.detail.maternelle
                                          .notAssessed
                                      }
                                    />
                                  </td>
                                </tr>
                              ))}
                            </tbody>
                          </table>
                        </div>
                      ),
                    )}
                    <p className="text-sm text-zinc-500 dark:text-zinc-400">
                      {t.bulletins.detail.maternelle.assessedCount} :{' '}
                      {detail.summary.assessedCount}/
                      {detail.summary.totalCount}
                    </p>
                  </div>
                ) : (
                  <p className="mt-5 text-sm text-zinc-500 dark:text-zinc-400">
                    {t.bulletins.detail.maternelle.noCompetencies}
                  </p>
                )}

                <div className="mt-4 text-sm">
                  <p className="text-zinc-700 dark:text-zinc-300">
                    {t.bulletins.detail.absences} :{' '}
                    {detail.summary.absences.total} (
                    {t.bulletins.detail.absencesJustified} :{' '}
                    {detail.summary.absences.justified})
                  </p>
                </div>
              </>
            ) : (
              <>
                {detail.summary.subjects.length > 0 ? (
                  <table className="mt-5 w-full text-sm">
                    <thead>
                      <tr className="border-b border-zinc-200 text-zinc-500 dark:border-zinc-800 dark:text-zinc-400">
                        <th className="py-2 text-start font-medium">
                          {t.bulletins.detail.subject}
                        </th>
                        <th className="py-2 text-start font-medium">
                          {t.bulletins.detail.average}
                        </th>
                        <th className="py-2 text-start font-medium">
                          {t.bulletins.detail.coefficient}
                        </th>
                        <th className="py-2 text-start font-medium">
                          {t.bulletins.detail.gradesCount}
                        </th>
                      </tr>
                    </thead>
                    <tbody className="divide-y divide-zinc-100 dark:divide-zinc-900">
                      {detail.summary.subjects.map((subject) => (
                        <tr key={subject.subject}>
                          <td className="py-2 text-zinc-800 dark:text-zinc-200">
                            {subject.subject}
                          </td>
                          <td className="py-2 text-zinc-800 dark:text-zinc-200">
                            {subject.average}
                          </td>
                          <td className="py-2 text-zinc-800 dark:text-zinc-200">
                            {subject.coefficientSum}
                          </td>
                          <td className="py-2 text-zinc-800 dark:text-zinc-200">
                            {subject.gradesCount}
                          </td>
                        </tr>
                      ))}
                    </tbody>
                  </table>
                ) : (
                  <p className="mt-5 text-sm text-zinc-500 dark:text-zinc-400">
                    {t.bulletins.detail.noGrades}
                  </p>
                )}

                <div className="mt-4 flex flex-wrap gap-x-8 gap-y-2 text-sm">
                  <p className="text-zinc-700 dark:text-zinc-300">
                    {t.bulletins.detail.overall} :{' '}
                    <span className="font-semibold text-zinc-950 dark:text-white">
                      {detail.summary.overallAverage ??
                        t.bulletins.detail.noOverall}
                    </span>
                  </p>
                  <p className="text-zinc-700 dark:text-zinc-300">
                    {t.bulletins.detail.absences} :{' '}
                    {detail.summary.absences.total} (
                    {t.bulletins.detail.absencesJustified} :{' '}
                    {detail.summary.absences.justified})
                  </p>
                </div>
              </>
            )}

            {detail.bulletin.status === 'draft' ? (
              <div className="mt-4 w-full sm:w-64">
                <ActionForm
                  action={validateBulletinAction}
                  submitLabel={t.bulletins.list.validate}
                  pendingLabel={t.bulletins.list.validating}
                  errorMessages={t.errors}
                  successMessages={t.success}
                >
                  <input type="hidden" name="locale" value={locale} />
                  <input type="hidden" name="schoolId" value={schoolId} />
                  <input
                    type="hidden"
                    name="bulletinId"
                    value={detail.bulletin.id}
                  />
                </ActionForm>
              </div>
            ) : null}
          </section>
        ) : null}

        <div className="grid gap-6 lg:grid-cols-2">
          <section className={cardClass}>
            <ActionForm
              action={generateBulletinAction}
              submitLabel={t.bulletins.form.submit}
              pendingLabel={t.bulletins.form.pending}
              errorMessages={t.errors}
              successMessages={t.success}
            >
              <input type="hidden" name="locale" value={locale} />
              <input type="hidden" name="schoolId" value={schoolId} />

              <div className="space-y-2">
                <label htmlFor="bulletin-student" className={labelClass}>
                  {t.bulletins.form.student}
                </label>
                <select
                  id="bulletin-student"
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

              <div className="space-y-2">
                <label htmlFor="bulletin-year" className={labelClass}>
                  {t.bulletins.form.year}
                </label>
                <select
                  id="bulletin-year"
                  name="academicYearId"
                  required
                  defaultValue=""
                  className={inputClass}
                >
                  <option value="" disabled>
                    {t.select}
                  </option>
                  {years.map((year) => (
                    <option key={year.id} value={year.id}>
                      {year.label}
                    </option>
                  ))}
                </select>
              </div>

              <div className="space-y-2">
                <label htmlFor="bulletin-term" className={labelClass}>
                  {t.bulletins.form.term}
                </label>
                <select
                  id="bulletin-term"
                  name="term"
                  required
                  defaultValue="1"
                  className={inputClass}
                >
                  <option value="1">{t.bulletins.terms['1']}</option>
                  <option value="2">{t.bulletins.terms['2']}</option>
                </select>
              </div>
            </ActionForm>
          </section>

          <section className={cardClass}>
            {bulletins.length === 0 ? (
              <p className="text-sm text-zinc-500 dark:text-zinc-400">
                {t.bulletins.list.empty}
              </p>
            ) : (
              <ul className="divide-y divide-zinc-200 dark:divide-zinc-800">
                {bulletins.map((bulletin) => (
                  <li
                    key={bulletin.id}
                    className="flex flex-wrap items-center justify-between gap-3 py-3 first:pt-0 last:pb-0"
                  >
                    <div>
                      <p className="font-medium text-zinc-950 dark:text-white">
                        {studentName(bulletin)}
                      </p>
                      <p className="text-sm text-zinc-500 dark:text-zinc-400">
                        {yearLabel(bulletin.academic_year_id)} ·{' '}
                        {termLabel(t.bulletins.terms, bulletin.term)}
                      </p>
                    </div>
                    <div className="flex flex-wrap items-center gap-2">
                      <span
                        className={
                          bulletin.status === 'validated'
                            ? 'rounded-full bg-emerald-50 px-3 py-1 text-xs font-medium text-emerald-800 dark:bg-emerald-950/60 dark:text-emerald-300'
                            : 'rounded-full bg-zinc-100 px-3 py-1 text-xs font-medium text-zinc-600 dark:bg-zinc-800 dark:text-zinc-300'
                        }
                      >
                        {bulletinStatuses[bulletin.status] ?? bulletin.status}
                      </span>
                      <Link
                        href={`?view=${bulletin.id}`}
                        className="rounded-full border border-zinc-300 px-3 py-1 text-xs font-medium text-zinc-700 transition hover:border-emerald-500 hover:text-emerald-700 dark:border-zinc-700 dark:text-zinc-200"
                      >
                        {t.bulletins.list.details}
                      </Link>
                      {bulletin.status === 'draft' ? (
                        <div className="w-44">
                          <ActionForm
                            action={validateBulletinAction}
                            submitLabel={t.bulletins.list.validate}
                            pendingLabel={t.bulletins.list.validating}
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
                              name="bulletinId"
                              value={bulletin.id}
                            />
                          </ActionForm>
                        </div>
                      ) : null}
                    </div>
                  </li>
                ))}
              </ul>
            )}
          </section>
        </div>
      </div>
    </SchoolShell>
  )
}