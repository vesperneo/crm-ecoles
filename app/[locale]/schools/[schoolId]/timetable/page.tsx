import { notFound, redirect } from 'next/navigation'
import { pickEmbedded, type Locale } from '@/lib/schools'
import { createSupabaseServerClient } from '@/lib/server/ssr'
import { cardClass, inputClass, labelClass } from '@/lib/ui'
import ar from '@/messages/ar.json'
import fr from '@/messages/fr.json'
import { ActionForm } from '../action-form'
import {
  addTimetableEntryAction,
  removeTimetableEntryAction,
} from '../actions'
import { SchoolShell } from '../school-shell'

const messages = { fr, ar }

export const instant = false

const DAYS = [1, 2, 3, 4, 5, 6]
const PERIODS = [1, 2, 3, 4, 5, 6, 7, 8, 9, 10, 11, 12]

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

type EntryRow = {
  id: string
  day_of_week: number
  period: number
  subject: string
  room: string | null
}

export default async function TimetablePage({
  params,
  searchParams,
}: {
  params: Promise<{ locale: string; schoolId: string }>
  searchParams: Promise<{ [key: string]: string | string[] | undefined }>
}) {
  const { locale: rawLocale, schoolId } = await params
  const { class: classParam } = await searchParams
  const classId =
    typeof classParam === 'string' && classParam ? classParam : null
  const locale = resolveLocale(rawLocale)
  const t = messages[locale].admin
  const dayLabels = t.timetable.days as Record<string, string>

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
  const classes = (classData ?? []) as unknown as ClassRow[]

  let selectedClass: ClassRow | null = null
  let entries: EntryRow[] = []

  if (classId) {
    selectedClass = classes.find((item) => item.id === classId) ?? null
    if (!selectedClass) notFound()

    const { data: entryData, error: entryError } = await supabase
      .from('timetable_entries')
      .select('id, day_of_week, period, subject, room')
      .eq('school_id', schoolId)
      .eq('class_id', classId)
      .order('day_of_week')
      .order('period')
    if (entryError) throw entryError
    entries = (entryData ?? []) as unknown as EntryRow[]
  }

  const selectedYear = pickEmbedded(selectedClass?.academic_years ?? null)
  const maxPeriod = entries.reduce(
    (max, entry) => Math.max(max, entry.period),
    0,
  )
  const gridPeriods = Array.from({ length: maxPeriod }, (_, index) => index + 1)

  const cellOf = (day: number, period: number): EntryRow | undefined =>
    entries.find(
      (entry) => entry.day_of_week === day && entry.period === period,
    )

  return (
    <SchoolShell locale={locale} schoolId={schoolId} active="timetable">
      <div className="space-y-6">
        <header>
          <h2 className="text-xl font-semibold tracking-tight text-zinc-950 dark:text-white">
            {t.timetable.title}
          </h2>
          <p className="mt-1 text-sm text-zinc-600 dark:text-zinc-400">
            {t.timetable.subtitle}
          </p>
        </header>

        <section className={cardClass}>
          <form method="get" className="flex flex-wrap items-end gap-3">
            <div className="min-w-56 flex-1 space-y-2">
              <label htmlFor="timetable-class" className={labelClass}>
                {t.timetable.class}
              </label>
              <select
                id="timetable-class"
                name="class"
                defaultValue={classId ?? ''}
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
            <button
              type="submit"
              className="rounded-full bg-emerald-700 px-4 py-2 text-sm font-semibold text-white transition hover:bg-emerald-800 dark:bg-emerald-600 dark:hover:bg-emerald-500"
            >
              {t.timetable.view}
            </button>
          </form>
        </section>

        {!selectedClass ? (
          <section className={cardClass}>
            <p className="text-sm text-zinc-500 dark:text-zinc-400">
              {t.timetable.pickClass}
            </p>
          </section>
        ) : (
          <>
            <section className={cardClass}>
              <h3 className="text-lg font-semibold text-zinc-950 dark:text-white">
                {selectedYear
                  ? `${selectedClass.name} — ${selectedYear.label}`
                  : selectedClass.name}
              </h3>
              <div className="mt-3 overflow-x-auto">
                <table className="w-full border-collapse text-sm">
                  <thead>
                    <tr>
                      <th className="border border-zinc-200 px-2 py-1 dark:border-zinc-800" />
                      {DAYS.map((day) => (
                        <th
                          key={day}
                          className="border border-zinc-200 px-2 py-1 text-start font-medium text-zinc-700 dark:border-zinc-800 dark:text-zinc-300"
                        >
                          {dayLabels[String(day)]}
                        </th>
                      ))}
                    </tr>
                  </thead>
                  <tbody>
                    {gridPeriods.length === 0 ? (
                      <tr>
                        <td
                          colSpan={DAYS.length + 1}
                          className="border border-zinc-200 px-2 py-4 text-center text-zinc-500 dark:border-zinc-800 dark:text-zinc-400"
                        >
                          {t.timetable.entries.empty}
                        </td>
                      </tr>
                    ) : (
                      gridPeriods.map((period) => (
                        <tr key={period}>
                          <td className="border border-zinc-200 px-2 py-1 text-center font-medium text-zinc-700 dark:border-zinc-800 dark:text-zinc-300">
                            {period}
                          </td>
                          {DAYS.map((day) => {
                            const cell = cellOf(day, period)
                            return (
                              <td
                                key={day}
                                className="border border-zinc-200 px-2 py-1 align-top dark:border-zinc-800"
                              >
                                {cell ? (
                                  <>
                                    <span className="font-medium text-zinc-900 dark:text-zinc-100">
                                      {cell.subject}
                                    </span>
                                    {cell.room ? (
                                      <span className="block text-xs text-zinc-500 dark:text-zinc-400">
                                        {cell.room}
                                      </span>
                                    ) : null}
                                  </>
                                ) : null}
                              </td>
                            )
                          })}
                        </tr>
                      ))
                    )}
                  </tbody>
                </table>
              </div>
            </section>

            <section className={cardClass}>
              <h3 className="text-lg font-semibold text-zinc-950 dark:text-white">
                {t.timetable.add.title}
              </h3>
              <ActionForm
                action={addTimetableEntryAction}
                submitLabel={t.timetable.add.submit}
                pendingLabel={t.timetable.add.pending}
                errorMessages={t.errors}
                successMessages={t.success}
              >
                <input type="hidden" name="locale" value={locale} />
                <input type="hidden" name="schoolId" value={schoolId} />
                <input
                  type="hidden"
                  name="classId"
                  value={selectedClass.id}
                />
                <input
                  type="hidden"
                  name="academicYearId"
                  value={selectedYear?.id ?? ''}
                />

                <div className="grid gap-4 sm:grid-cols-2">
                  <div className="space-y-2">
                    <label
                      htmlFor="timetable-day"
                      className={labelClass}
                    >
                      {t.timetable.add.day}
                    </label>
                    <select
                      id="timetable-day"
                      name="dayOfWeek"
                      required
                      defaultValue=""
                      className={inputClass}
                    >
                      <option value="" disabled>
                        {t.select}
                      </option>
                      {DAYS.map((day) => (
                        <option key={day} value={day}>
                          {dayLabels[String(day)]}
                        </option>
                      ))}
                    </select>
                  </div>
                  <div className="space-y-2">
                    <label
                      htmlFor="timetable-period"
                      className={labelClass}
                    >
                      {t.timetable.add.period}
                    </label>
                    <select
                      id="timetable-period"
                      name="period"
                      required
                      defaultValue=""
                      className={inputClass}
                    >
                      <option value="" disabled>
                        {t.select}
                      </option>
                      {PERIODS.map((period) => (
                        <option key={period} value={period}>
                          {period}
                        </option>
                      ))}
                    </select>
                  </div>
                </div>

                <div className="grid gap-4 sm:grid-cols-2">
                  <div className="space-y-2">
                    <label
                      htmlFor="timetable-subject"
                      className={labelClass}
                    >
                      {t.timetable.add.subject}
                    </label>
                    <input
                      id="timetable-subject"
                      name="subject"
                      required
                      className={inputClass}
                    />
                  </div>
                  <div className="space-y-2">
                    <label
                      htmlFor="timetable-room"
                      className={labelClass}
                    >
                      {t.timetable.add.room}
                    </label>
                    <input
                      id="timetable-room"
                      name="room"
                      className={inputClass}
                    />
                  </div>
                </div>
              </ActionForm>
            </section>

            <section className={cardClass}>
              <h3 className="text-lg font-semibold text-zinc-950 dark:text-white">
                {t.timetable.entries.title}
              </h3>
              {entries.length === 0 ? (
                <p className="mt-3 text-sm text-zinc-500 dark:text-zinc-400">
                  {t.timetable.entries.empty}
                </p>
              ) : (
                <ul className="mt-3 divide-y divide-zinc-200 dark:divide-zinc-800">
                  {entries.map((entry) => (
                    <li
                      key={entry.id}
                      className="flex flex-wrap items-center justify-between gap-3 py-2 first:pt-0 last:pb-0"
                    >
                      <span className="text-sm text-zinc-800 dark:text-zinc-200">
                        {dayLabels[String(entry.day_of_week)]} —{' '}
                        {t.timetable.add.period} {entry.period} —{' '}
                        {entry.subject}
                        {entry.room ? ` (${entry.room})` : ''}
                      </span>
                      <div className="w-36 shrink-0">
                        <ActionForm
                          action={removeTimetableEntryAction}
                          submitLabel={t.timetable.entries.delete}
                          pendingLabel={t.timetable.add.pending}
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
                            name="entryId"
                            value={entry.id}
                          />
                        </ActionForm>
                      </div>
                    </li>
                  ))}
                </ul>
              )}
            </section>
          </>
        )}
      </div>
    </SchoolShell>
  )
}