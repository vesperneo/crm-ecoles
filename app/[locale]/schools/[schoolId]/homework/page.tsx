import { notFound, redirect } from 'next/navigation'
import { pickEmbedded, type Locale } from '@/lib/schools'
import { createSupabaseServerClient } from '@/lib/server/ssr'
import { cardClass, inputClass, labelClass } from '@/lib/ui'
import ar from '@/messages/ar.json'
import fr from '@/messages/fr.json'
import { ActionForm } from '../action-form'
import { createHomeworkAction } from '../actions'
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

type YearRow = { id: string; label: string }

type HomeworkRow = {
  id: string
  title: string
  description: string | null
  due_date: string | null
  academic_year_id: string
  classes: { name: string } | { name: string }[] | null
}

export default async function HomeworkPage({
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

  const { data: yearData, error: yearError } = await supabase
    .from('academic_years')
    .select('id, label')
    .eq('school_id', schoolId)
    .order('label')
  if (yearError) throw yearError

  const { data: homeworkData, error: homeworkError } = await supabase
    .from('homework')
    .select(
      'id, title, description, due_date, academic_year_id, classes(name)',
    )
    .eq('school_id', schoolId)
    .order('created_at', { ascending: false })
    .limit(100)
  if (homeworkError) throw homeworkError

  const classes = (classData ?? []) as unknown as ClassRow[]
  const years = (yearData ?? []) as unknown as YearRow[]
  const homework = (homeworkData ?? []) as unknown as HomeworkRow[]

  return (
    <SchoolShell locale={locale} schoolId={schoolId} active="homework">
      <div className="space-y-6">
        <header>
          <h2 className="text-xl font-semibold tracking-tight text-zinc-950 dark:text-white">
            {t.homework.title}
          </h2>
          <p className="mt-1 text-sm text-zinc-600 dark:text-zinc-400">
            {t.homework.subtitle}
          </p>
        </header>

        <div className="grid gap-6 lg:grid-cols-2">
          <section className={cardClass}>
            <ActionForm
              action={createHomeworkAction}
              submitLabel={t.homework.form.submit}
              pendingLabel={t.homework.form.pending}
              errorMessages={t.errors}
              successMessages={t.success}
            >
              <input type="hidden" name="locale" value={locale} />
              <input type="hidden" name="schoolId" value={schoolId} />

              <div className="space-y-2">
                <label htmlFor="homework-class" className={labelClass}>
                  {t.homework.form.class}
                </label>
                <select
                  id="homework-class"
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
                <label htmlFor="homework-title" className={labelClass}>
                  {t.homework.form.title}
                </label>
                <input
                  id="homework-title"
                  name="title"
                  required
                  className={inputClass}
                />
              </div>

              <div className="space-y-2">
                <label
                  htmlFor="homework-description"
                  className={labelClass}
                >
                  {t.homework.form.description}
                </label>
                <textarea
                  id="homework-description"
                  name="description"
                  rows={3}
                  className={inputClass}
                />
              </div>

              <div className="space-y-2">
                <label htmlFor="homework-due-date" className={labelClass}>
                  {t.homework.form.dueDate}
                </label>
                <input
                  id="homework-due-date"
                  name="dueDate"
                  type="date"
                  className={inputClass}
                />
              </div>
            </ActionForm>
          </section>

          <section className={cardClass}>
            {homework.length === 0 ? (
              <p className="text-sm text-zinc-500 dark:text-zinc-400">
                {t.homework.list.empty}
              </p>
            ) : (
              <ul className="divide-y divide-zinc-200 dark:divide-zinc-800">
                {homework.map((item) => {
                  const className = pickEmbedded(item.classes)
                  const year =
                    years.find(
                      (candidate) =>
                        candidate.id === item.academic_year_id,
                    ) ?? null
                  return (
                    <li
                      key={item.id}
                      className="py-3 first:pt-0 last:pb-0"
                    >
                      <div className="flex flex-wrap items-center justify-between gap-2">
                        <p className="font-medium text-zinc-950 dark:text-white">
                          {item.title}
                        </p>
                        <span className="rounded-full bg-zinc-100 px-3 py-1 text-xs font-medium text-zinc-600 dark:bg-zinc-800 dark:text-zinc-300">
                          {item.due_date
                            ? `${t.homework.list.due} : ${item.due_date}`
                            : t.homework.list.noDue}
                        </span>
                      </div>
                      <p className="mt-1 text-sm text-zinc-500 dark:text-zinc-400">
                        {className ? `${className.name}` : '—'}
                        {year ? ` · ${year.label}` : ''}
                      </p>
                      {item.description ? (
                        <p className="mt-1 text-sm text-zinc-500 dark:text-zinc-400">
                          {item.description}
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