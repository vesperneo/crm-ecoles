import { notFound, redirect } from 'next/navigation'
import { CYCLES, type EducationCycle } from '@/lib/levels'
import { pickEmbedded, type Locale } from '@/lib/schools'
import { listSchoolLevels } from '@/lib/server/school-levels'
import { createSupabaseServerClient } from '@/lib/server/ssr'
import { cardClass, inputClass, labelClass, secondaryButtonClass } from '@/lib/ui'
import ar from '@/messages/ar.json'
import fr from '@/messages/fr.json'
import { ActionForm } from '../action-form'
import { addGuardianAction, createStudentAction } from '../actions'
import { SchoolShell } from '../school-shell'

const messages = { fr, ar }

export const instant = false

function resolveLocale(value: string): Locale {
  if (value === 'fr' || value === 'ar') return value
  notFound()
}

type StudentRow = {
  id: string
  first_name: string
  last_name: string
  birth_date: string | null
  cycle: EducationCycle
  level: string
  user_id: string | null
}

type GuardianRow = { id: string; first_name: string; last_name: string }

type GuardianLinkRow = {
  student_id: string
  relationship: string
  guardians: GuardianRow | GuardianRow[] | null
}

type GuardianSummary = { name: string; relationship: string }

export default async function StudentsPage({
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

  const levelCatalog = await listSchoolLevels(schoolId, supabase)

  const { data: studentData, error: studentError } = await supabase
    .from('students')
    .select('id, first_name, last_name, birth_date, cycle, level, user_id')
    .eq('school_id', schoolId)
    .order('last_name')
    .order('first_name')
  if (studentError) throw studentError

  const { data: linkData, error: linkError } = await supabase
    .from('student_guardians')
    .select('student_id, relationship, guardians(id, first_name, last_name)')
    .eq('school_id', schoolId)
  if (linkError) throw linkError

  const students = (studentData ?? []) as unknown as StudentRow[]
  const links = (linkData ?? []) as unknown as GuardianLinkRow[]

  const guardiansByStudent = new Map<string, GuardianSummary[]>()
  for (const link of links) {
    const guardian = pickEmbedded(link.guardians)
    if (!guardian) continue
    const summaries = guardiansByStudent.get(link.student_id) ?? []
    summaries.push({
      name: `${guardian.last_name} ${guardian.first_name}`,
      relationship: link.relationship,
    })
    guardiansByStudent.set(link.student_id, summaries)
  }

  return (
    <SchoolShell locale={locale} schoolId={schoolId} active="students">
      <div className="space-y-6">
        <header className="flex flex-wrap items-start justify-between gap-3">
          <div>
            <h2 className="text-xl font-semibold tracking-tight text-foreground">
              {t.students.title}
            </h2>
            <p className="mt-1 text-sm text-muted-foreground">
              {t.students.subtitle}
            </p>
          </div>
          <a
            href={`/api/schools/${schoolId}/students/export`}
            className={secondaryButtonClass}
          >
            {t.students.export}
          </a>
        </header>

        <section className={cardClass}>
          {students.length === 0 ? (
            <p className="text-sm text-muted-foreground">
              {t.students.empty}
            </p>
          ) : (
            <ul className="divide-y divide-border">
              {students.map((student) => {
                const guardians = guardiansByStudent.get(student.id) ?? []
                return (
                  <li
                    key={student.id}
                    className="flex flex-wrap items-start justify-between gap-3 py-4 first:pt-0 last:pb-0"
                  >
                    <div>
                      <p className="font-medium text-foreground">
                        {student.last_name} {student.first_name}
                      </p>
                      <p className="mt-1 text-sm text-muted-foreground">
                        {t.students.list.birthDate} : {student.birth_date ?? '—'}{' '}
                        · {t.cycles[student.cycle]} · {student.level}
                      </p>
                      {guardians.length > 0 ? (
                        <p className="mt-1 text-sm text-muted-foreground">
                          {t.students.list.guardians} :{' '}
                          {guardians
                            .map(
                              (guardian) =>
                                `${guardian.name} (${guardian.relationship})`,
                            )
                            .join(', ')}
                        </p>
                      ) : null}
                    </div>
                    <span
                      className={
                        student.user_id
                          ? 'rounded-full bg-primary-soft px-3 py-1 text-xs font-medium text-primary-soft-foreground'
                          : 'rounded-full bg-muted px-3 py-1 text-xs font-medium text-muted-foreground'
                      }
                    >
                      {student.user_id
                        ? t.students.list.accountYes
                        : t.students.list.accountNo}
                    </span>
                  </li>
                )
              })}
            </ul>
          )}
        </section>

        <div className="grid gap-6 lg:grid-cols-2">
          <section className={cardClass}>
            <h3 className="text-lg font-semibold text-foreground">
              {t.students.create.title}
            </h3>
            <ActionForm
              action={createStudentAction}
              submitLabel={t.students.create.submit}
              pendingLabel={t.students.create.pending}
              errorMessages={t.errors}
              successMessages={t.success}
            >
              <input type="hidden" name="locale" value={locale} />
              <input type="hidden" name="schoolId" value={schoolId} />

              <div className="space-y-2">
                <label
                  htmlFor="student-first-name"
                  className={labelClass}
                >
                  {t.students.create.firstName}
                </label>
                <input
                  id="student-first-name"
                  name="firstName"
                  required
                  className={inputClass}
                />
              </div>

              <div className="space-y-2">
                <label htmlFor="student-last-name" className={labelClass}>
                  {t.students.create.lastName}
                </label>
                <input
                  id="student-last-name"
                  name="lastName"
                  required
                  className={inputClass}
                />
              </div>

              <div className="space-y-2">
                <label htmlFor="student-birth-date" className={labelClass}>
                  {t.students.create.birthDate}
                </label>
                <input
                  id="student-birth-date"
                  name="birthDate"
                  type="date"
                  className={inputClass}
                />
              </div>

              <div className="space-y-2">
                <label htmlFor="student-level" className={labelClass}>
                  {t.students.create.level}
                </label>
                <select
                  id="student-level"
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
                <label htmlFor="student-email" className={labelClass}>
                  {t.students.create.email}
                </label>
                <input
                  id="student-email"
                  name="email"
                  type="email"
                  className={inputClass}
                />
                <p className="text-xs text-muted-foreground">
                  {t.students.create.emailHint}
                </p>
              </div>
            </ActionForm>
          </section>

          {students.length > 0 ? (
            <section className={cardClass}>
              <h3 className="text-lg font-semibold text-foreground">
                {t.students.guardian.title}
              </h3>
              <ActionForm
                action={addGuardianAction}
                submitLabel={t.students.guardian.submit}
                pendingLabel={t.students.guardian.pending}
                errorMessages={t.errors}
                successMessages={t.success}
              >
                <input type="hidden" name="locale" value={locale} />
                <input type="hidden" name="schoolId" value={schoolId} />

                <div className="space-y-2">
                  <label htmlFor="guardian-student" className={labelClass}>
                    {t.students.guardian.student}
                  </label>
                  <select
                    id="guardian-student"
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
                        {student.last_name} {student.first_name} —{' '}
                        {student.level}
                      </option>
                    ))}
                  </select>
                </div>

                <div className="space-y-2">
                  <label
                    htmlFor="guardian-first-name"
                    className={labelClass}
                  >
                    {t.students.guardian.firstName}
                  </label>
                  <input
                    id="guardian-first-name"
                    name="firstName"
                    required
                    className={inputClass}
                  />
                </div>

                <div className="space-y-2">
                  <label htmlFor="guardian-last-name" className={labelClass}>
                    {t.students.guardian.lastName}
                  </label>
                  <input
                    id="guardian-last-name"
                    name="lastName"
                    required
                    className={inputClass}
                  />
                </div>

                <div className="space-y-2">
                  <label htmlFor="guardian-email" className={labelClass}>
                    {t.students.guardian.email}
                  </label>
                  <input
                    id="guardian-email"
                    name="email"
                    type="email"
                    required
                    className={inputClass}
                  />
                </div>

                <div className="space-y-2">
                  <label htmlFor="guardian-phone" className={labelClass}>
                    {t.students.guardian.phone}
                  </label>
                  <input
                    id="guardian-phone"
                    name="phone"
                    type="tel"
                    className={inputClass}
                  />
                </div>

                <div className="space-y-2">
                  <label
                    htmlFor="guardian-relationship"
                    className={labelClass}
                  >
                    {t.students.guardian.relationship}
                  </label>
                  <input
                    id="guardian-relationship"
                    name="relationship"
                    required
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