import { notFound, redirect } from 'next/navigation'
import { pickEmbedded, type Locale } from '@/lib/schools'
import { createSupabaseServerClient } from '@/lib/server/ssr'
import { cardClass } from '@/lib/ui'
import ar from '@/messages/ar.json'
import fr from '@/messages/fr.json'
import { SchoolShell } from '../school-shell'
import { AttendanceForm } from './attendance-form'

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

type EnrollmentRow = { student_id: string; class_id: string }

type AttendanceRow = {
  id: string
  academic_date: string
  status: string
  students:
    | { first_name: string; last_name: string }
    | { first_name: string; last_name: string }[]
    | null
  classes: { name: string } | { name: string }[] | null
}

export default async function AttendancePage({
  params,
}: {
  params: Promise<{ locale: string; schoolId: string }>
}) {
  const { locale: rawLocale, schoolId } = await params
  const locale = resolveLocale(rawLocale)
  const t = messages[locale].admin
  const attendanceStatuses = t.attendance.statuses as Record<string, string>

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

  const { data: enrollmentData, error: enrollmentError } = await supabase
    .from('enrollments')
    .select('student_id, class_id')
    .eq('school_id', schoolId)
  if (enrollmentError) throw enrollmentError

  const { data: attendanceData, error: attendanceError } = await supabase
    .from('attendance')
    .select(
      'id, academic_date, status, students(first_name, last_name), classes(name)',
    )
    .eq('school_id', schoolId)
    .order('academic_date', { ascending: false })
    .limit(50)
  if (attendanceError) throw attendanceError

  const classes = (classData ?? []) as unknown as ClassRow[]
  const students = (studentData ?? []) as unknown as StudentRow[]
  const enrollments = (enrollmentData ?? []) as unknown as EnrollmentRow[]
  const attendance = (attendanceData ?? []) as unknown as AttendanceRow[]

  return (
    <SchoolShell locale={locale} schoolId={schoolId} active="attendance">
      <div className="space-y-6">
        <header>
          <h2 className="text-xl font-semibold tracking-tight text-zinc-950 dark:text-white">
            {t.attendance.title}
          </h2>
          <p className="mt-1 text-sm text-zinc-600 dark:text-zinc-400">
            {t.attendance.subtitle}
          </p>
        </header>

        <div className="grid gap-6 lg:grid-cols-2">
          <section className={cardClass}>
            <AttendanceForm
              locale={locale}
              schoolId={schoolId}
              classes={classes.map((item) => {
                const year = pickEmbedded(item.academic_years)
                return {
                  id: item.id,
                  label: year ? `${item.name} — ${year.label}` : item.name,
                }
              })}
              students={students.map((student) => ({
                id: student.id,
                label: `${student.last_name} ${student.first_name}`,
              }))}
              enrollments={enrollments.map((row) => ({
                studentId: row.student_id,
                classId: row.class_id,
              }))}
              labels={{
                class: t.attendance.form.class,
                date: t.attendance.form.date,
                students: t.attendance.form.students,
                absent: t.attendance.form.absent,
                justified: t.attendance.form.justified,
                select: t.select,
                pickClass: t.attendance.form.pickClass,
                noStudent: t.attendance.form.noStudent,
              }}
              submitLabel={t.attendance.form.submit}
              pendingLabel={t.attendance.form.pending}
              errorMessages={t.errors}
              successMessages={t.success}
            />
          </section>

          <section className={cardClass}>
            <h3 className="text-lg font-semibold text-zinc-950 dark:text-white">
              {t.attendance.recent.title}
            </h3>
            {attendance.length === 0 ? (
              <p className="mt-3 text-sm text-zinc-500 dark:text-zinc-400">
                {t.attendance.recent.empty}
              </p>
            ) : (
              <ul className="mt-3 divide-y divide-zinc-200 dark:divide-zinc-800">
                {attendance.map((row) => {
                  const student = pickEmbedded(row.students)
                  const item = pickEmbedded(row.classes)
                  return (
                    <li
                      key={row.id}
                      className="flex flex-wrap items-center justify-between gap-2 py-3 first:pt-0 last:pb-0"
                    >
                      <div>
                        <p className="font-medium text-zinc-950 dark:text-white">
                          {student
                            ? `${student.last_name} ${student.first_name}`
                            : '—'}
                          {item ? ` · ${item.name}` : ''}
                        </p>
                        <p className="text-sm text-zinc-500 dark:text-zinc-400">
                          {row.academic_date}
                        </p>
                      </div>
                      <span
                        className={
                          row.status === 'absent'
                            ? 'rounded-full bg-red-50 px-3 py-1 text-xs font-medium text-red-700 dark:bg-red-950/60 dark:text-red-300'
                            : 'rounded-full bg-zinc-100 px-3 py-1 text-xs font-medium text-zinc-600 dark:bg-zinc-800 dark:text-zinc-300'
                        }
                      >
                        {attendanceStatuses[row.status] ?? row.status}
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