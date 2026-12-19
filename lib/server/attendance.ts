import { assertActiveSchoolStaff, getAdmin } from './admin'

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

  return { recorded: rows.length }
}