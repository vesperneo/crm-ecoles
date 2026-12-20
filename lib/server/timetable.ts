import { assertActiveSchoolStaff, getAdmin } from './admin'

export type TimetableEntryInput = {
  classId: string
  academicYearId: string
  dayOfWeek: number
  period: number
  subject: string
  room?: string | null
}

export type CreatedTimetableEntry = { entryId: string }

function clean(value: string | null | undefined): string {
  return (value ?? '').trim()
}

export async function addTimetableEntry(
  callerId: string,
  schoolId: string,
  input: TimetableEntryInput,
): Promise<CreatedTimetableEntry> {
  await assertActiveSchoolStaff(callerId, schoolId, [
    'direction',
    'secretariat',
  ])

  const classId = clean(input.classId)
  const academicYearId = clean(input.academicYearId)
  const subject = clean(input.subject)
  if (!classId || !academicYearId || !subject) throw new Error('invalid')

  const dayOfWeek = input.dayOfWeek
  if (!Number.isInteger(dayOfWeek) || dayOfWeek < 1 || dayOfWeek > 6) {
    throw new Error('invalid')
  }
  const period = input.period
  if (!Number.isInteger(period) || period < 1 || period > 12) {
    throw new Error('invalid')
  }

  const admin = getAdmin()
  const { data, error } = await admin
    .from('timetable_entries')
    .insert({
      school_id: schoolId,
      class_id: classId,
      academic_year_id: academicYearId,
      day_of_week: dayOfWeek,
      period,
      subject,
      room: clean(input.room) || null,
    })
    .select('id')
    .single()

  if (error) {
    const message = error.message ?? ''
    if (message.includes('duplicate key')) throw new Error('duplicate')
    if (message.includes('violates foreign key constraint')) {
      throw new Error('invalid')
    }
    throw error
  }

  return { entryId: data.id as string }
}

export async function removeTimetableEntry(
  callerId: string,
  schoolId: string,
  entryId: string,
): Promise<void> {
  await assertActiveSchoolStaff(callerId, schoolId, [
    'direction',
    'secretariat',
  ])

  const id = clean(entryId)
  if (!id) throw new Error('invalid')

  const admin = getAdmin()
  const { data: existing, error: selectError } = await admin
    .from('timetable_entries')
    .select('id')
    .eq('id', id)
    .eq('school_id', schoolId)
    .maybeSingle()
  if (selectError) throw selectError
  if (!existing) throw new Error('entry_not_found')

  const { error } = await admin
    .from('timetable_entries')
    .delete()
    .eq('id', id)
    .eq('school_id', schoolId)
  if (error) throw error
}