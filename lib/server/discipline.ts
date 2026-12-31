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

export const POINT_DELTA_MIN = -20
export const POINT_DELTA_MAX = 20

export type RecordSanctionInput = {
  studentId: string
  /** Optional incident (same student, same school). */
  incidentId?: string | null
  /** YYYY-MM-DD */
  academicDate: string
  /** Free label defined by the school (e.g. « retenue », « avertissement »). */
  kind: string
  description?: string | null
}

export type RecordPointsInput = {
  studentId: string
  /** YYYY-MM-DD */
  academicDate: string
  /** Non-zero integer within ±20 (accepts the form string). */
  delta: number | string
  reason: string
}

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

/**
 * Records a sanction for a student (lot 21), optionally linked to one of the
 * student's incidents in the same school. Gated to direction + teachers.
 */
export async function recordSanction(
  callerId: string,
  schoolId: string,
  input: RecordSanctionInput,
): Promise<RecordedIncident> {
  await assertActiveSchoolStaff(callerId, schoolId, [
    'direction',
    'enseignant',
  ])

  const studentId = clean(input.studentId)
  if (!studentId) throw new Error('invalid')
  const academicDate = parseDate(input.academicDate)
  const kind = clean(input.kind)
  if (!kind) throw new Error('invalid')

  await assertStudentInSchool(schoolId, studentId)

  const admin = getAdmin()
  const incidentId = clean(input.incidentId) || null
  if (incidentId) {
    const { data: incident, error: incidentError } = await admin
      .from('discipline_incidents')
      .select('id')
      .eq('id', incidentId)
      .eq('school_id', schoolId)
      .eq('student_id', studentId)
      .maybeSingle()
    if (incidentError) throw incidentError
    if (!incident) throw new Error('incident_not_found')
  }

  const { data, error } = await admin
    .from('discipline_sanctions')
    .insert({
      school_id: schoolId,
      student_id: studentId,
      incident_id: incidentId,
      academic_date: academicDate,
      kind,
      description: clean(input.description) || null,
      recorded_by: callerId,
    })
    .select('id')
    .single()
  if (error) throw error

  return { id: data.id as string }
}

function parseDelta(value: number | string): number {
  const text = typeof value === 'number' ? String(value) : clean(value)
  if (!/^-?\d+$/.test(text)) throw new Error('invalid')
  const delta = Number(text)
  if (
    !Number.isInteger(delta) ||
    delta === 0 ||
    delta < POINT_DELTA_MIN ||
    delta > POINT_DELTA_MAX
  ) {
    throw new Error('invalid')
  }
  return delta
}

/**
 * Records a behavior-points entry (lot 21): positive or negative delta with a
 * reason. The student's total is the sum of their deltas (computed on read).
 */
export async function recordPoints(
  callerId: string,
  schoolId: string,
  input: RecordPointsInput,
): Promise<RecordedIncident> {
  await assertActiveSchoolStaff(callerId, schoolId, [
    'direction',
    'enseignant',
  ])

  const studentId = clean(input.studentId)
  if (!studentId) throw new Error('invalid')
  const academicDate = parseDate(input.academicDate)
  const delta = parseDelta(input.delta)
  const reason = clean(input.reason)
  if (!reason) throw new Error('invalid')

  await assertStudentInSchool(schoolId, studentId)

  const admin = getAdmin()
  const { data, error } = await admin
    .from('discipline_points')
    .insert({
      school_id: schoolId,
      student_id: studentId,
      academic_date: academicDate,
      delta,
      reason,
      recorded_by: callerId,
    })
    .select('id')
    .single()
  if (error) throw error

  return { id: data.id as string }
}