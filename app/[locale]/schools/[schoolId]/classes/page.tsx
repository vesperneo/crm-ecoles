import { notFound, redirect } from 'next/navigation'
import { CYCLES, type EducationCycle } from '@/lib/levels'
import { getUserEmails } from '@/lib/server/admin'
import { pickEmbedded, type Locale } from '@/lib/schools'
import { listSchoolLevels } from '@/lib/server/school-levels'
import { createSupabaseServerClient } from '@/lib/server/ssr'
import { cardClass, inputClass, labelClass } from '@/lib/ui'
import ar from '@/messages/ar.json'
import fr from '@/messages/fr.json'
import { ActionForm } from '../action-form'
import {
  assignTeacherAction,
  createClassAction,
  createYearAction,
  enrollStudentAction,
  removeTeacherAction,
} from '../actions'
import { SchoolShell } from '../school-shell'

const messages = { fr, ar }

export const instant = false

function resolveLocale(value: string): Locale {
  if (value === 'fr' || value === 'ar') return value
  notFound()
}

type YearRow = {
  id: string
  label: string
  starts_on: string | null
  ends_on: string | null
  is_current: boolean
}

type ClassRow = {
  id: string
  name: string
  cycle: EducationCycle
  level: string
  academic_years: { label: string } | { label: string }[] | null
}

type EnrollmentRow = {
  id: string
  status: string
  academic_year_id: string
  students:
    | { first_name: string; last_name: string }
    | { first_name: string; last_name: string }[]
    | null
  classes: { name: string } | { name: string }[] | null
}

type StudentOption = { id: string; first_name: string; last_name: string }

type AssignmentRow = {
  id: string
  class_id: string
  teacher_user_id: string
  subject: string | null
  classes: { name: string } | { name: string }[] | null
}

function periodLabel(startsOn: string | null, endsOn: string | null): string {
  if (!startsOn && !endsOn) return '—'
  return `${startsOn ?? '…'} → ${endsOn ?? '…'}`
}

export default async function ClassesPage({
  params,
}: {
  params: Promise<{ locale: string; schoolId: string }>
}) {
  const { locale: rawLocale, schoolId } = await params
  const locale = resolveLocale(rawLocale)
  const t = messages[locale].admin
  const enrollmentStatuses = t.classes.enrollments.statuses as Record<
    string,
    string
  >

  const supabase = await createSupabaseServerClient()
  const {
    data: { user },
  } = await supabase.auth.getUser()
  if (!user) redirect(`/${locale}/login`)

  const levelCatalog = await listSchoolLevels(schoolId, supabase)

  const { data: yearData, error: yearError } = await supabase
    .from('academic_years')
    .select('id, label, starts_on, ends_on, is_current')
    .eq('school_id', schoolId)
    .order('label')
  if (yearError) throw yearError

  const { data: classData, error: classError } = await supabase
    .from('classes')
    .select('id, name, cycle, level, academic_years(label)')
    .eq('school_id', schoolId)
    .order('name')
  if (classError) throw classError

  const { data: enrollmentData, error: enrollmentError } = await supabase
    .from('enrollments')
    .select('id, status, academic_year_id, students(first_name, last_name), classes(name)')
    .eq('school_id', schoolId)
    .order('created_at')
  if (enrollmentError) throw enrollmentError

  const { data: studentData, error: studentError } = await supabase
    .from('students')
    .select('id, first_name, last_name')
    .eq('school_id', schoolId)
    .order('last_name')
    .order('first_name')
  if (studentError) throw studentError

  const { data: assignmentData, error: assignmentError } = await supabase
    .from('class_teachers')
    .select('id, class_id, teacher_user_id, subject, classes(name)')
    .eq('school_id', schoolId)
    .order('created_at')
  if (assignmentError) throw assignmentError

  const { data: teacherData, error: teacherError } = await supabase
    .from('memberships')
    .select('user_id')
    .eq('school_id', schoolId)
    .eq('role', 'enseignant')
  if (teacherError) throw teacherError

  const years = (yearData ?? []) as unknown as YearRow[]
  const classes = (classData ?? []) as unknown as ClassRow[]
  const enrollments = (enrollmentData ?? []) as unknown as EnrollmentRow[]
  const studentOptions = (studentData ?? []) as unknown as StudentOption[]
  const assignments = (assignmentData ?? []) as unknown as AssignmentRow[]
  const teacherUserIds = (teacherData ?? []).map(
    (row) => (row as { user_id: string }).user_id,
  )

  const teacherEmails = await getUserEmails(
    Array.from(
      new Set([
        ...assignments.map((assignment) => assignment.teacher_user_id),
        ...teacherUserIds,
      ]),
    ),
  )

  return (
    <SchoolShell locale={locale} schoolId={schoolId} active="classes">
      <div className="space-y-6">
        <header>
          <h2 className="text-xl font-semibold tracking-tight text-zinc-950 dark:text-white">
            {t.classes.title}
          </h2>
          <p className="mt-1 text-sm text-zinc-600 dark:text-zinc-400">
            {t.classes.subtitle}
          </p>
        </header>

        <div className="grid gap-6 lg:grid-cols-2">
          <section className={cardClass}>
            <h3 className="text-lg font-semibold text-zinc-950 dark:text-white">
              {t.classes.years.title}
            </h3>
            {years.length === 0 ? (
              <p className="mt-3 text-sm text-zinc-500 dark:text-zinc-400">
                {t.classes.years.empty}
              </p>
            ) : (
              <ul className="mt-3 divide-y divide-zinc-200 dark:divide-zinc-800">
                {years.map((year) => (
                  <li
                    key={year.id}
                    className="flex flex-wrap items-center justify-between gap-2 py-3 first:pt-0 last:pb-0"
                  >
                    <div>
                      <p className="font-medium text-zinc-950 dark:text-white">
                        {year.label}
                      </p>
                      <p className="text-sm text-zinc-500 dark:text-zinc-400">
                        {periodLabel(year.starts_on, year.ends_on)}
                      </p>
                    </div>
                    {year.is_current ? (
                      <span className="rounded-full bg-emerald-50 px-3 py-1 text-xs font-medium text-emerald-800 dark:bg-emerald-950/60 dark:text-emerald-300">
                        {t.classes.years.current}
                      </span>
                    ) : null}
                  </li>
                ))}
              </ul>
            )}
          </section>

          {years.length > 0 ? (
            <section className={cardClass}>
              <h3 className="text-lg font-semibold text-zinc-950 dark:text-white">
                {t.classes.years.create.title}
              </h3>
              <ActionForm
                action={createYearAction}
                submitLabel={t.classes.years.create.submit}
                pendingLabel={t.classes.years.create.pending}
                errorMessages={t.errors}
                successMessages={t.success}
              >
                <input type="hidden" name="locale" value={locale} />
                <input type="hidden" name="schoolId" value={schoolId} />

                <div className="space-y-2">
                  <label htmlFor="year-label" className={labelClass}>
                    {t.classes.years.create.label}
                  </label>
                  <input
                    id="year-label"
                    name="label"
                    required
                    className={inputClass}
                  />
                </div>

                <div className="grid gap-4 sm:grid-cols-2">
                  <div className="space-y-2">
                    <label htmlFor="year-starts-on" className={labelClass}>
                      {t.classes.years.create.startsOn}
                    </label>
                    <input
                      id="year-starts-on"
                      name="startsOn"
                      type="date"
                      className={inputClass}
                    />
                  </div>
                  <div className="space-y-2">
                    <label htmlFor="year-ends-on" className={labelClass}>
                      {t.classes.years.create.endsOn}
                    </label>
                    <input
                      id="year-ends-on"
                      name="endsOn"
                      type="date"
                      className={inputClass}
                    />
                  </div>
                </div>

                <label className="flex items-center gap-2 text-sm text-zinc-800 dark:text-zinc-200">
                  <input
                    name="isCurrent"
                    type="checkbox"
                    className="size-4 rounded border-zinc-300 text-emerald-600 focus:ring-emerald-500 dark:border-zinc-700"
                  />
                  {t.classes.years.create.isCurrent}
                </label>
              </ActionForm>
            </section>
          ) : null}
        </div>

        <div className="grid gap-6 lg:grid-cols-2">
          <section className={cardClass}>
            <h3 className="text-lg font-semibold text-zinc-950 dark:text-white">
              {t.classes.classList.title}
            </h3>
            {classes.length === 0 ? (
              <p className="mt-3 text-sm text-zinc-500 dark:text-zinc-400">
                {t.classes.classList.empty}
              </p>
            ) : (
              <ul className="mt-3 divide-y divide-zinc-200 dark:divide-zinc-800">
                {classes.map((item) => {
                  const year = pickEmbedded(item.academic_years)
                  return (
                    <li
                      key={item.id}
                      className="flex flex-wrap items-center justify-between gap-2 py-3 first:pt-0 last:pb-0"
                    >
                      <div>
                        <p className="font-medium text-zinc-950 dark:text-white">
                          {item.name}
                        </p>
                        <p className="text-sm text-zinc-500 dark:text-zinc-400">
                          {t.cycles[item.cycle]} · {item.level}
                          {year ? ` · ${year.label}` : ''}
                        </p>
                      </div>
                    </li>
                  )
                })}
              </ul>
            )}
          </section>

          {years.length > 0 ? (
            <section className={cardClass}>
              <h3 className="text-lg font-semibold text-zinc-950 dark:text-white">
                {t.classes.createClass.title}
              </h3>
              <ActionForm
                action={createClassAction}
                submitLabel={t.classes.createClass.submit}
                pendingLabel={t.classes.createClass.pending}
                errorMessages={t.errors}
                successMessages={t.success}
              >
                <input type="hidden" name="locale" value={locale} />
                <input type="hidden" name="schoolId" value={schoolId} />

                <div className="space-y-2">
                  <label htmlFor="class-year" className={labelClass}>
                    {t.classes.createClass.year}
                  </label>
                  <select
                    id="class-year"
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
                  <label htmlFor="class-name" className={labelClass}>
                    {t.classes.createClass.name}
                  </label>
                  <input
                    id="class-name"
                    name="name"
                    required
                    className={inputClass}
                  />
                </div>

                <div className="space-y-2">
                  <label htmlFor="class-level" className={labelClass}>
                    {t.classes.createClass.level}
                  </label>
                  <select
                    id="class-level"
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
              </ActionForm>
            </section>
          ) : null}
        </div>

        <div className="grid gap-6 lg:grid-cols-2">
          <section className={cardClass}>
            <h3 className="text-lg font-semibold text-zinc-950 dark:text-white">
              {t.classes.enrollments.title}
            </h3>
            {enrollments.length === 0 ? (
              <p className="mt-3 text-sm text-zinc-500 dark:text-zinc-400">
                {t.classes.enrollments.empty}
              </p>
            ) : (
              <ul className="mt-3 divide-y divide-zinc-200 dark:divide-zinc-800">
                {enrollments.map((enrollment) => {
                  const student = pickEmbedded(enrollment.students)
                  const item = pickEmbedded(enrollment.classes)
                  const year =
                    years.find(
                      (candidate) =>
                        candidate.id === enrollment.academic_year_id,
                    ) ?? null
                  return (
                    <li
                      key={enrollment.id}
                      className="flex flex-wrap items-center justify-between gap-2 py-3 first:pt-0 last:pb-0"
                    >
                      <div>
                        <p className="font-medium text-zinc-950 dark:text-white">
                          {student
                            ? `${student.last_name} ${student.first_name}`
                            : '—'}
                          {item ? ` → ${item.name}` : ''}
                        </p>
                        {year ? (
                          <p className="text-sm text-zinc-500 dark:text-zinc-400">
                            {year.label}
                          </p>
                        ) : null}
                      </div>
                      <span className="rounded-full bg-zinc-100 px-3 py-1 text-xs font-medium text-zinc-600 dark:bg-zinc-800 dark:text-zinc-300">
                        {enrollmentStatuses[enrollment.status] ??
                          enrollment.status}
                      </span>
                    </li>
                  )
                })}
              </ul>
            )}
          </section>

          {studentOptions.length > 0 && classes.length > 0 ? (
            <section className={cardClass}>
              <h3 className="text-lg font-semibold text-zinc-950 dark:text-white">
                {t.classes.enrollments.create.title}
              </h3>
              <ActionForm
                action={enrollStudentAction}
                submitLabel={t.classes.enrollments.create.submit}
                pendingLabel={t.classes.enrollments.create.pending}
                errorMessages={t.errors}
                successMessages={t.success}
              >
                <input type="hidden" name="locale" value={locale} />
                <input type="hidden" name="schoolId" value={schoolId} />

                <div className="space-y-2">
                  <label
                    htmlFor="enrollment-student"
                    className={labelClass}
                  >
                    {t.classes.enrollments.create.student}
                  </label>
                  <select
                    id="enrollment-student"
                    name="studentId"
                    required
                    defaultValue=""
                    className={inputClass}
                  >
                    <option value="" disabled>
                      {t.select}
                    </option>
                    {studentOptions.map((student) => (
                      <option key={student.id} value={student.id}>
                        {student.last_name} {student.first_name}
                      </option>
                    ))}
                  </select>
                </div>

                <div className="space-y-2">
                  <label htmlFor="enrollment-class" className={labelClass}>
                    {t.classes.enrollments.create.class}
                  </label>
                  <select
                    id="enrollment-class"
                    name="classId"
                    required
                    defaultValue=""
                    className={inputClass}
                  >
                    <option value="" disabled>
                      {t.select}
                    </option>
                    {classes.map((item) => {
                      const year = pickEmbedded(item.academic_years)
                      return (
                        <option key={item.id} value={item.id}>
                          {item.name} — {t.cycles[item.cycle]} {item.level}
                          {year ? ` (${year.label})` : ''}
                        </option>
                      )
                    })}
                  </select>
                </div>
              </ActionForm>
            </section>
          ) : null}
        </div>

        <div className="grid gap-6 lg:grid-cols-2">
          <section className={cardClass}>
            <h3 className="text-lg font-semibold text-zinc-950 dark:text-white">
              {t.classes.assignments.title}
            </h3>
            {assignments.length === 0 ? (
              <p className="mt-3 text-sm text-zinc-500 dark:text-zinc-400">
                {t.classes.assignments.empty}
              </p>
            ) : (
              <ul className="mt-3 divide-y divide-zinc-200 dark:divide-zinc-800">
                {assignments.map((assignment) => {
                  const item = pickEmbedded(assignment.classes)
                  const teacher =
                    teacherEmails.get(assignment.teacher_user_id) ??
                    assignment.teacher_user_id
                  return (
                    <li
                      key={assignment.id}
                      className="flex flex-wrap items-center justify-between gap-3 py-2 first:pt-0 last:pb-0"
                    >
                      <span className="text-sm text-zinc-800 dark:text-zinc-200">
                        {item?.name ?? '—'}
                        {assignment.subject ? ` · ${assignment.subject}` : ''}
                        {' — '}
                        {teacher}
                      </span>
                      <div className="w-36 shrink-0">
                        <ActionForm
                          action={removeTeacherAction}
                          submitLabel={t.classes.assignments.remove}
                          pendingLabel={t.classes.assignments.removePending}
                          errorMessages={t.errors}
                          successMessages={t.success}
                        >
                          <input type="hidden" name="locale" value={locale} />
                          <input
                            type="hidden"
                            name="schoolId"
                            value={schoolId}
                          />
                          <input
                            type="hidden"
                            name="assignmentId"
                            value={assignment.id}
                          />
                        </ActionForm>
                      </div>
                    </li>
                  )
                })}
              </ul>
            )}
          </section>

          {classes.length > 0 && teacherUserIds.length > 0 ? (
            <section className={cardClass}>
              <h3 className="text-lg font-semibold text-zinc-950 dark:text-white">
                {t.classes.assignments.create.title}
              </h3>
              <ActionForm
                action={assignTeacherAction}
                submitLabel={t.classes.assignments.create.submit}
                pendingLabel={t.classes.assignments.create.pending}
                errorMessages={t.errors}
                successMessages={t.success}
              >
                <input type="hidden" name="locale" value={locale} />
                <input type="hidden" name="schoolId" value={schoolId} />

                <div className="space-y-2">
                  <label htmlFor="assign-class" className={labelClass}>
                    {t.classes.assignments.create.class}
                  </label>
                  <select
                    id="assign-class"
                    name="classId"
                    required
                    defaultValue=""
                    className={inputClass}
                  >
                    <option value="" disabled>
                      {t.select}
                    </option>
                    {classes.map((item) => {
                      const year = pickEmbedded(item.academic_years)
                      return (
                        <option key={item.id} value={item.id}>
                          {item.name} — {t.cycles[item.cycle]} {item.level}
                          {year ? ` (${year.label})` : ''}
                        </option>
                      )
                    })}
                  </select>
                </div>

                <div className="space-y-2">
                  <label htmlFor="assign-teacher" className={labelClass}>
                    {t.classes.assignments.create.teacher}
                  </label>
                  <select
                    id="assign-teacher"
                    name="teacherUserId"
                    required
                    defaultValue=""
                    className={inputClass}
                  >
                    <option value="" disabled>
                      {t.select}
                    </option>
                    {teacherUserIds.map((id) => (
                      <option key={id} value={id}>
                        {teacherEmails.get(id) ?? id}
                      </option>
                    ))}
                  </select>
                </div>

                <div className="space-y-2">
                  <label htmlFor="assign-subject" className={labelClass}>
                    {t.classes.assignments.create.subject}
                  </label>
                  <input
                    id="assign-subject"
                    name="subject"
                    className={inputClass}
                  />
                </div>
              </ActionForm>
            </section>
          ) : null}
        </div>
      </div>
    </SchoolShell>
  )
}