import { notFound, redirect } from 'next/navigation'
import { pickEmbedded, type Locale } from '@/lib/schools'
import { createSupabaseServerClient } from '@/lib/server/ssr'
import { cardClass, inputClass, labelClass } from '@/lib/ui'
import ar from '@/messages/ar.json'
import fr from '@/messages/fr.json'
import { ActionForm } from '../action-form'
import { recordGradeAction } from '../actions'
import { SchoolShell } from '../school-shell'

const messages = { fr, ar }

export const instant = false

function resolveLocale(value: string): Locale {
  if (value === 'fr' || value === 'ar') return value
  notFound()
}

type ClassRow = {
  id: string
  name: string
  academic_years:
    | { id: string; label: string }
    | { id: string; label: string }[]
    | null
}

type StudentRow = { id: string; first_name: string; last_name: string }

type GradeRow = {
  id: string
  subject: string
  value: number
  coefficient: number
  term: number
  students:
    | { first_name: string; last_name: string }
    | { first_name: string; last_name: string }[]
    | null
  classes: { name: string } | { name: string }[] | null
}

function termLabel(
  terms: { '1': string; '2': string },
  term: number,
): string {
  if (term === 1) return terms['1']
  if (term === 2) return terms['2']
  return String(term)
}

export default async function GradesPage({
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

  const { data: classData, error: classError } = await supabase
    .from('classes')
    .select('id, name, academic_years(id, label)')
    .eq('school_id', schoolId)
    .order('name')
  if (classError) throw classError

  const { data: studentData, error: studentError } = await supabase
    .from('students')
    .select('id, first_name, last_name')
    .eq('school_id', schoolId)
    .order('last_name')
    .order('first_name')
  if (studentError) throw studentError

  const { data: gradeData, error: gradeError } = await supabase
    .from('grades')
    .select(
      'id, subject, value, coefficient, term, students(first_name, last_name), classes(name)',
    )
    .eq('school_id', schoolId)
    .order('created_at', { ascending: false })
    .limit(100)
  if (gradeError) throw gradeError

  const classes = (classData ?? []) as unknown as ClassRow[]
  const students = (studentData ?? []) as unknown as StudentRow[]
  const grades = (gradeData ?? []) as unknown as GradeRow[]

  return (
    <SchoolShell locale={locale} schoolId={schoolId} active="grades">
      <div className="space-y-6">
        <header>
          <h2 className="text-xl font-semibold tracking-tight text-zinc-950 dark:text-white">
            {t.grades.title}
          </h2>
          <p className="mt-1 text-sm text-zinc-600 dark:text-zinc-400">
            {t.grades.subtitle}
          </p>
        </header>

        <div className="grid gap-6 lg:grid-cols-2">
          <section className={cardClass}>
            <ActionForm
              action={recordGradeAction}
              submitLabel={t.grades.form.submit}
              pendingLabel={t.grades.form.pending}
              errorMessages={t.errors}
              successMessages={t.success}
            >
              <input type="hidden" name="locale" value={locale} />
              <input type="hidden" name="schoolId" value={schoolId} />

              <div className="space-y-2">
                <label htmlFor="grade-class" className={labelClass}>
                  {t.grades.form.class}
                </label>
                <select
                  id="grade-class"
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
                        {year ? `${item.name} — ${year.label}` : item.name}
                      </option>
                    )
                  })}
                </select>
              </div>

              <div className="space-y-2">
                <label htmlFor="grade-student" className={labelClass}>
                  {t.grades.form.student}
                </label>
                <select
                  id="grade-student"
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
                <label htmlFor="grade-subject" className={labelClass}>
                  {t.grades.form.subject}
                </label>
                <input
                  id="grade-subject"
                  name="subject"
                  required
                  className={inputClass}
                />
              </div>

              <div className="grid gap-4 sm:grid-cols-2">
                <div className="space-y-2">
                  <label htmlFor="grade-value" className={labelClass}>
                    {t.grades.form.value}
                  </label>
                  <input
                    id="grade-value"
                    name="value"
                    type="number"
                    step="0.25"
                    min="0"
                    max="20"
                    required
                    className={inputClass}
                  />
                </div>
                <div className="space-y-2">
                  <label
                    htmlFor="grade-coefficient"
                    className={labelClass}
                  >
                    {t.grades.form.coefficient}
                  </label>
                  <input
                    id="grade-coefficient"
                    name="coefficient"
                    type="number"
                    step="0.5"
                    min="0.5"
                    className={inputClass}
                  />
                </div>
              </div>

              <div className="space-y-2">
                <label htmlFor="grade-term" className={labelClass}>
                  {t.grades.form.term}
                </label>
                <select
                  id="grade-term"
                  name="term"
                  required
                  defaultValue="1"
                  className={inputClass}
                >
                  <option value="1">{t.grades.terms['1']}</option>
                  <option value="2">{t.grades.terms['2']}</option>
                </select>
              </div>
            </ActionForm>
          </section>

          <section className={cardClass}>
            <h3 className="text-lg font-semibold text-zinc-950 dark:text-white">
              {t.grades.recent.title}
            </h3>
            {grades.length === 0 ? (
              <p className="mt-3 text-sm text-zinc-500 dark:text-zinc-400">
                {t.grades.recent.empty}
              </p>
            ) : (
              <ul className="mt-3 divide-y divide-zinc-200 dark:divide-zinc-800">
                {grades.map((grade) => {
                  const student = pickEmbedded(grade.students)
                  const item = pickEmbedded(grade.classes)
                  return (
                    <li
                      key={grade.id}
                      className="flex flex-wrap items-center justify-between gap-2 py-3 first:pt-0 last:pb-0"
                    >
                      <div>
                        <p className="font-medium text-zinc-950 dark:text-white">
                          {grade.subject} — {grade.value}/20
                        </p>
                        <p className="text-sm text-zinc-500 dark:text-zinc-400">
                          {student
                            ? `${student.last_name} ${student.first_name}`
                            : '—'}
                          {item ? ` · ${item.name}` : ''} ·{' '}
                          {termLabel(t.grades.terms, grade.term)}
                        </p>
                      </div>
                      <span className="rounded-full bg-zinc-100 px-3 py-1 text-xs font-medium text-zinc-600 dark:bg-zinc-800 dark:text-zinc-300">
                        {t.grades.form.coefficient} {Number(grade.coefficient)}
                      </span>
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