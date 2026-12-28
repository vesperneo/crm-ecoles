import type { SupabaseClient } from '@supabase/supabase-js'
import { assertActiveSchoolStaff, getAdmin } from './admin'
import { insertNotifications, type NotificationInsert } from './notifications'

export type AttendanceStatus = 'absent' | 'justified'

export type AttendanceEntry = {
  studentId: string
  status: AttendanceStatus
  notes?: string | null
}

export type RecordAttendanceInput = {
  classId: string
  academicYearId: string
  date: string
  entries: AttendanceEntry[]
}

export type RecordedAttendance = { recorded: number }

function clean(value: string | null | undefined): string {
  return (value ?? '').trim()
}

function parseDate(value: string): string {
  const trimmed = clean(value)
  if (!/^\d{4}-\d{2}-\d{2}$/.test(trimmed)) throw new Error('invalid')
  const date = new Date(`${trimmed}T00:00:00Z`)
  if (
    Number.isNaN(date.getTime()) ||
    date.toISOString().slice(0, 10) !== trimmed
  ) {
    throw new Error('invalid')
  }
  return trimmed
}

function parseStatus(value: string): AttendanceStatus {
  if (value === 'absent' || value === 'justified') return value
  throw new Error('invalid')
}

function mapAttendanceError(error: { message?: string | null }): Error | null {
  const message = error.message ?? ''
  if (message.includes('not_enrolled')) return new Error('not_enrolled')
  if (message.includes('duplicate key')) return new Error('duplicate')
  return null
}

export async function recordAttendance(
  callerId: string,
  schoolId: string,
  input: RecordAttendanceInput,
): Promise<RecordedAttendance> {
  await assertActiveSchoolStaff(callerId, schoolId, [
    'direction',
    'enseignant',
  ])

  const classId = clean(input.classId)
  const academicYearId = clean(input.academicYearId)
  const date = parseDate(input.date)
  if (!classId || !academicYearId) throw new Error('invalid')

  const entries = input.entries ?? []
  if (entries.length === 0) throw new Error('invalid')

  const rows = entries.map((entry) => {
    const studentId = clean(entry.studentId)
    if (!studentId) throw new Error('invalid')
    return {
      school_id: schoolId,
      student_id: studentId,
      class_id: classId,
      academic_year_id: academicYearId,
      academic_date: date,
      status: parseStatus(entry.status),
      notes: clean(entry.notes) || null,
      recorded_by: callerId,
    }
  })

  const admin = getAdmin()

  // Lot 19 — capture prior statuses BEFORE the upsert so we only notify
  // students newly marked absent (no duplicate notifications when the day is
  // re-recorded).
  const absentStudentIds = [
    ...new Set(
      rows.filter((row) => row.status === 'absent').map((row) => row.student_id),
    ),
  ]
  const previouslyAbsent = new Set<string>()
  if (absentStudentIds.length > 0) {
    const { data: prev, error: prevError } = await admin
      .from('attendance')
      .select('student_id, status')
      .eq('school_id', schoolId)
      .eq('academic_date', date)
      .in('student_id', absentStudentIds)
    if (prevError) throw prevError
    for (const row of (prev ?? []) as {
      student_id: string
      status: string
    }[]) {
      if (row.status === 'absent') previouslyAbsent.add(row.student_id)
    }
  }
  const newAbsentIds = absentStudentIds.filter(
    (id) => !previouslyAbsent.has(id),
  )

  const { error: upsertError } = await admin
    .from('attendance')
    .upsert(rows, { onConflict: 'student_id,academic_date' })
  if (upsertError) {
    const mapped = mapAttendanceError(upsertError)
    throw mapped ?? upsertError
  }

  const studentIds = [...new Set(rows.map((row) => row.student_id))]
  const { error: deleteError } = await admin
    .from('attendance')
    .delete()
    .eq('school_id', schoolId)
    .eq('class_id', classId)
    .eq('academic_year_id', academicYearId)
    .eq('academic_date', date)
    .not('student_id', 'in', `(${studentIds.join(',')})`)
  if (deleteError) {
    const mapped = mapAttendanceError(deleteError)
    throw mapped ?? deleteError
  }

  // Lot 19 — notify guardians of newly-absent students (best-effort).
  if (newAbsentIds.length > 0) {
    await notifyAbsences(
      admin,
      callerId,
      schoolId,
      { classId, date },
      newAbsentIds,
    )
  }

  return { recorded: rows.length }
}

type GuardianLinkRow = {
  student_id: string
  guardians: { user_id: string | null } | { user_id: string | null }[] | null
}

/**
 * Best-effort trigger (lot 19): notifies the guardians (account-linked,
 * `guardians.user_id`) of students newly marked absent. The attendance record
 * is already committed — a notification failure must never fail it. Push
 * (lot 18) rides along inside `insertNotifications` and is inert in dev.
 */
async function notifyAbsences(
  admin: SupabaseClient,
  callerId: string,
  schoolId: string,
  ctx: { classId: string; date: string },
  studentIds: string[],
): Promise<void> {
  try {
    const { data: studentsData, error: studentsError } = await admin
      .from('students')
      .select('id, first_name, last_name')
      .eq('school_id', schoolId)
      .in('id', studentIds)
    if (studentsError) throw studentsError

    const nameById = new Map<string, string>()
    for (const student of (studentsData ?? []) as {
      id: string
      first_name: string
      last_name: string
    }[]) {
      nameById.set(student.id, `${student.last_name} ${student.first_name}`)
    }

    const { data: links, error: linksError } = await admin
      .from('student_guardians')
      .select('student_id, guardians(user_id)')
      .eq('school_id', schoolId)
      .in('student_id', studentIds)
    if (linksError) throw linksError

    const guardianIdsByStudent = new Map<string, Set<string>>()
    for (const link of (links ?? []) as GuardianLinkRow[]) {
      const guardian = Array.isArray(link.guardians)
        ? link.guardians[0]
        : link.guardians
      const userId = guardian?.user_id
      if (!userId) continue
      const set = guardianIdsByStudent.get(link.student_id) ?? new Set<string>()
      set.add(userId)
      guardianIdsByStudent.set(link.student_id, set)
    }

    const notifications: NotificationInsert[] = []
    for (const studentId of studentIds) {
      const guardians = guardianIdsByStudent.get(studentId)
      if (!guardians || guardians.size === 0) continue
      const name = nameById.get(studentId) ?? studentId
      for (const userId of guardians) {
        notifications.push({
          schoolId,
          userId,
          type: 'absence_recorded',
          title: `Absence enregistrée — ${name}`,
          body: `Absence du ${ctx.date}.`,
          payload: {
            student_id: studentId,
            academic_date: ctx.date,
            class_id: ctx.classId,
          },
          createdBy: callerId,
        })
      }
    }

    await insertNotifications(notifications)
  } catch {
    // Best-effort: the absence stays recorded, the notification is lost.
  }
}