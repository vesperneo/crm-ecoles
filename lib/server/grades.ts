import { assertActiveSchoolStaff, getAdmin } from './admin'

export type RecordGradeInput = {
  classId: string
  academicYearId: string
  studentId: string
  subject: string
  value: number
  coefficient?: number
  term?: number
}

export type RecordedGrade = { gradeId: string }

function clean(value: string | null | undefined): string {
  return (value ?? '').trim()
}

function parseValue(value: number): number {
  if (
    typeof value !== 'number' ||
    !Number.isFinite(value) ||
    value < 0 ||
    value > 20
  ) {
    throw new Error('invalid')
  }
  return value
}

function parseCoefficient(value: number | undefined): number {
  if (value === undefined) return 1
  if (typeof value !== 'number' || !Number.isFinite(value) || value <= 0) {
    throw new Error('invalid')
  }
  return value
}

function parseTerm(value: number | undefined): number {
  if (value === undefined) return 1
  if (value !== 1 && value !== 2) throw new Error('invalid')
  return value
}

export async function recordGrade(
  callerId: string,
  schoolId: string,
  input: RecordGradeInput,
): Promise<RecordedGrade> {
  await assertActiveSchoolStaff(callerId, schoolId, [
    'direction',
    'enseignant',
  ])

  const classId = clean(input.classId)
  const academicYearId = clean(input.academicYearId)
  const studentId = clean(input.studentId)
  const subject = clean(input.subject)
  if (!classId || !academicYearId || !studentId || !subject) {
    throw new Error('invalid')
  }

  const value = parseValue(input.value)
  const coefficient = parseCoefficient(input.coefficient)
  const term = parseTerm(input.term)

  const admin = getAdmin()
  const { data, error } = await admin
    .from('grades')
    .insert({
      school_id: schoolId,
      student_id: studentId,
      class_id: classId,
      academic_year_id: academicYearId,
      subject,
      value,
      coefficient,
      term,
      recorded_by: callerId,
    })
    .select('id')
    .single()

  if (error) {
    const message = error.message ?? ''
    if (message.includes('not_enrolled')) throw new Error('not_enrolled')
    if (message.includes('violates check constraint')) {
      throw new Error('invalid')
    }
    throw error
  }

  return { gradeId: data.id as string }
}