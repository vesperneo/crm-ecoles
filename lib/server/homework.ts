import { assertActiveSchoolStaff, getAdmin } from './admin'

export type CreateHomeworkInput = {
  classId: string
  academicYearId: string
  title: string
  description?: string | null
  dueDate?: string | null
}

export type CreatedHomework = { homeworkId: string }

function clean(value: string | null | undefined): string {
  return (value ?? '').trim()
}

function parseDueDate(value: string | null | undefined): string | null {
  if (value == null) return null
  const trimmed = value.trim()
  if (!trimmed) return null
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

export async function createHomework(
  callerId: string,
  schoolId: string,
  input: CreateHomeworkInput,
): Promise<CreatedHomework> {
  await assertActiveSchoolStaff(callerId, schoolId, [
    'direction',
    'enseignant',
  ])

  const classId = clean(input.classId)
  const academicYearId = clean(input.academicYearId)
  const title = clean(input.title)
  if (!classId || !academicYearId || !title) throw new Error('invalid')

  const dueDate = parseDueDate(input.dueDate)
  const description = clean(input.description) || null

  const admin = getAdmin()
  const { data, error } = await admin
    .from('homework')
    .insert({
      school_id: schoolId,
      class_id: classId,
      academic_year_id: academicYearId,
      title,
      description,
      due_date: dueDate,
      created_by: callerId,
    })
    .select('id')
    .single()

  if (error) {
    const message = error.message ?? ''
    if (
      message.includes('violates foreign key constraint') ||
      message.includes('violates check constraint')
    ) {
      throw new Error('invalid')
    }
    throw error
  }

  return { homeworkId: data.id as string }
}