import {
  assertActiveSchoolStaff,
  assertStudentInSchool,
  getAdmin,
} from './admin'

export type DisciplineSeverity = 'faible' | 'moyenne' | 'grave'

const SEVERITIES: readonly string[] = ['faible', 'moyenne', 'grave']

export type RecordIncidentInput = {
  studentId: string
  /** YYYY-MM-DD */
  academicDate: string
  /** Free label defined by the school (e.g. « retard », « incident »). */
  category: string
  severity?: string
  description?: string | null
}

export type RecordedIncident = { id: string }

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

/**
 * Records a behavior incident for a student (lot 20 — discipline / vie
 * scolaire). Gated to direction + teachers (like attendance); the student must
 * belong to the school. Sanctions / points and parent notification are
 * documented follow-ups.
 */
export async function recordDisciplineIncident(
  callerId: string,
  schoolId: string,
  input: RecordIncidentInput,
): Promise<RecordedIncident> {
  await assertActiveSchoolStaff(callerId, schoolId, [
    'direction',
    'enseignant',
  ])

  const studentId = clean(input.studentId)
  if (!studentId) throw new Error('invalid')
  const academicDate = parseDate(input.academicDate)
  const category = clean(input.category)
  if (!category) throw new Error('invalid')
  const severity = clean(input.severity) || 'faible'
  if (!SEVERITIES.includes(severity)) throw new Error('invalid')

  await assertStudentInSchool(schoolId, studentId)

  const admin = getAdmin()
  const { data, error } = await admin
    .from('discipline_incidents')
    .insert({
      school_id: schoolId,
      student_id: studentId,
      academic_date: academicDate,
      category,
      severity,
      description: clean(input.description) || null,
      recorded_by: callerId,
    })
    .select('id')
    .single()
  if (error) throw error

  return { id: data.id as string }
}