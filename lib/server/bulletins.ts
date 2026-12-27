import type { SupabaseClient } from '@supabase/supabase-js'
import type { AcquisitionLevel } from '../maternelle'
import {
  assertActiveSchoolStaff,
  assertStudentInSchool,
  getAdmin,
} from './admin'
import { insertNotifications } from './notifications'

export type GenerateBulletinInput = {
  studentId: string
  academicYearId: string
  term: number
}

export type GeneratedBulletin = { bulletinId: string; status: string }

export type BulletinSubjectSummary = {
  subject: string
  average: number
  coefficientSum: number
  gradesCount: number
}

export type BulletinAbsences = { total: number; justified: number }

export type BulletinSummary = {
  subjects: BulletinSubjectSummary[]
  overallAverage: number | null
  absences: BulletinAbsences
}

/** One active maternelle competency with the student's assessed level. */
export type MaternelleCompetencyRow = {
  competencyId: string
  domain: string
  label: string
  level: AcquisitionLevel | null
}

/**
 * Maternelle bulletin summary (lot 11d): the school's active competency
 * catalog merged with the student's assessed levels for the term. Competencies
 * without an assessment carry `level: null` (« non évalué »). No /20 average —
 * maternelle is assessed by acquisition levels, not grades (ADR lot 11).
 */
export type MaternelleBulletinSummary = {
  competencies: MaternelleCompetencyRow[]
  assessedCount: number
  totalCount: number
  absences: BulletinAbsences
}

type SubjectRpcRow = {
  subject: string
  average: number | string
  coefficient_sum: number | string
  grades_count: number
}

type AbsencesRpcRow = { total: number; justified: number }

type CompetencyRow = { id: string; domain: string; label: string }

type AssessmentRow = { competency_id: string; level: AcquisitionLevel }

function clean(value: string | null | undefined): string {
  return (value ?? '').trim()
}

function parseTerm(value: number): number {
  if (value !== 1 && value !== 2) throw new Error('invalid')
  return value
}

function round2(value: number): number {
  return Math.round(value * 100) / 100
}

export async function generateBulletin(
  callerId: string,
  schoolId: string,
  input: GenerateBulletinInput,
): Promise<GeneratedBulletin> {
  await assertActiveSchoolStaff(callerId, schoolId, [
    'direction',
    'secretariat',
  ])

  const studentId = clean(input.studentId)
  const academicYearId = clean(input.academicYearId)
  if (!studentId || !academicYearId) throw new Error('invalid')
  const term = parseTerm(input.term)

  const admin = getAdmin()
  await assertStudentInSchool(schoolId, studentId)

  const { data: year, error: yearError } = await admin
    .from('academic_years')
    .select('id')
    .eq('id', academicYearId)
    .eq('school_id', schoolId)
    .maybeSingle()
  if (yearError) throw yearError
  if (!year) throw new Error('invalid')

  const { data: existing, error: existingError } = await admin
    .from('bulletins')
    .select('id, status')
    .eq('school_id', schoolId)
    .eq('student_id', studentId)
    .eq('academic_year_id', academicYearId)
    .eq('term', term)
    .maybeSingle()
  if (existingError) throw existingError
  if (existing) {
    return {
      bulletinId: existing.id as string,
      status: existing.status as string,
    }
  }

  const { data: inserted, error: insertError } = await admin
    .from('bulletins')
    .insert({
      school_id: schoolId,
      student_id: studentId,
      academic_year_id: academicYearId,
      term,
    })
    .select('id, status')
    .single()

  if (insertError) {
    const message = insertError.message ?? ''
    if (message.includes('duplicate key')) {
      const { data: raced, error: racedError } = await admin
        .from('bulletins')
        .select('id, status')
        .eq('school_id', schoolId)
        .eq('student_id', studentId)
        .eq('academic_year_id', academicYearId)
        .eq('term', term)
        .maybeSingle()
      if (racedError) throw racedError
      if (raced) {
        return {
          bulletinId: raced.id as string,
          status: raced.status as string,
        }
      }
    }
    throw insertError
  }

  return {
    bulletinId: inserted.id as string,
    status: inserted.status as string,
  }
}

export async function validateBulletin(
  callerId: string,
  schoolId: string,
  bulletinId: string,
): Promise<void> {
  await assertActiveSchoolStaff(callerId, schoolId, ['direction'])

  const id = clean(bulletinId)
  if (!id) throw new Error('invalid')

  const admin = getAdmin()
  const { data: bulletin, error: selectError } = await admin
    .from('bulletins')
    .select('id, status, student_id, academic_year_id, term')
    .eq('id', id)
    .eq('school_id', schoolId)
    .maybeSingle()
  if (selectError) throw selectError
  if (!bulletin) throw new Error('bulletin_not_found')
  if (bulletin.status === 'validated') return

  const { error } = await admin
    .from('bulletins')
    .update({
      status: 'validated',
      validated_by: callerId,
      validated_at: new Date().toISOString(),
    })
    .eq('id', id)
    .eq('school_id', schoolId)
  if (error) throw error

  await notifyBulletinValidated(admin, callerId, schoolId, {
    bulletinId: id,
    studentId: bulletin.student_id as string,
    academicYearId: bulletin.academic_year_id as string,
    term: bulletin.term as number,
  })
}

type GuardianLinkRow = {
  guardians: { user_id: string | null } | { user_id: string | null }[] | null
}

/**
 * Best-effort trigger (lot 13): notifies account-linked guardians
 * (`guardians.user_id`) that a bulletin was validated. The validation is
 * already committed — a notification failure must never fail it, so errors
 * are swallowed here.
 */
async function notifyBulletinValidated(
  admin: SupabaseClient,
  actorId: string,
  schoolId: string,
  input: {
    bulletinId: string
    studentId: string
    academicYearId: string
    term: number
  },
): Promise<void> {
  try {
    const { data: studentData, error: studentError } = await admin
      .from('students')
      .select('first_name, last_name')
      .eq('id', input.studentId)
      .eq('school_id', schoolId)
      .maybeSingle()
    if (studentError) throw studentError

    const { data: links, error: linksError } = await admin
      .from('student_guardians')
      .select('guardians(user_id)')
      .eq('school_id', schoolId)
      .eq('student_id', input.studentId)
    if (linksError) throw linksError

    const userIds = new Set<string>()
    for (const link of (links ?? []) as GuardianLinkRow[]) {
      const guardian = Array.isArray(link.guardians)
        ? link.guardians[0]
        : link.guardians
      const userId = guardian?.user_id
      if (userId) userIds.add(userId)
    }
    if (userIds.size === 0) return

    const student = studentData as {
      first_name: string
      last_name: string
    } | null
    const studentName = student
      ? `${student.last_name} ${student.first_name}`
      : input.studentId

    await insertNotifications(
      [...userIds].map((userId) => ({
        schoolId,
        userId,
        type: 'bulletin_validated' as const,
        title: `Bulletin validé — ${studentName}`,
        payload: {
          bulletin_id: input.bulletinId,
          student_id: input.studentId,
          academic_year_id: input.academicYearId,
          term: input.term,
        },
        createdBy: actorId,
      })),
    )
  } catch {
    // Best-effort: the bulletin stays validated, the notification is lost.
  }
}

export async function getBulletinSummary(
  callerId: string,
  schoolId: string,
  studentId: string,
  academicYearId: string,
  term: number,
): Promise<BulletinSummary> {
  await assertActiveSchoolStaff(callerId, schoolId, [
    'direction',
    'secretariat',
    'enseignant',
  ])

  const cleanStudentId = clean(studentId)
  const cleanYearId = clean(academicYearId)
  if (!cleanStudentId || !cleanYearId) throw new Error('invalid')
  const cleanTerm = parseTerm(term)

  const admin = getAdmin()
  await assertStudentInSchool(schoolId, cleanStudentId)

  const { data: subjectsData, error: subjectsError } = await admin.rpc(
    'bulletin_subjects',
    {
      p_student: cleanStudentId,
      p_year: cleanYearId,
      p_term: cleanTerm,
    },
  )
  if (subjectsError) throw subjectsError

  const { data: absencesData, error: absencesError } = await admin.rpc(
    'bulletin_absences',
    { p_student: cleanStudentId, p_year: cleanYearId },
  )
  if (absencesError) throw absencesError

  const subjects: BulletinSubjectSummary[] = (
    (subjectsData ?? []) as SubjectRpcRow[]
  ).map((row) => ({
    subject: row.subject,
    average: Number(row.average),
    coefficientSum: Number(row.coefficient_sum),
    gradesCount: Number(row.grades_count),
  }))

  let weighted = 0
  let coefficientTotal = 0
  for (const subject of subjects) {
    weighted += subject.average * subject.coefficientSum
    coefficientTotal += subject.coefficientSum
  }

  const absencesRow = ((absencesData ?? []) as AbsencesRpcRow[])[0]

  return {
    subjects,
    overallAverage:
      coefficientTotal > 0
        ? round2(weighted / coefficientTotal)
        : null,
    absences: {
      total: Number(absencesRow?.total ?? 0),
      justified: Number(absencesRow?.justified ?? 0),
    },
  }
}

/**
 * Maternelle bulletin summary (lot 11d). Same staff gate as
 * `getBulletinSummary`, but the summary is the school's active competency
 * catalog merged with the student's assessed levels — no /20 average.
 * Refuses non-maternelle students (`not_maternelle`).
 */
export async function getMaternelleBulletinSummary(
  callerId: string,
  schoolId: string,
  studentId: string,
  academicYearId: string,
  term: number,
): Promise<MaternelleBulletinSummary> {
  await assertActiveSchoolStaff(callerId, schoolId, [
    'direction',
    'secretariat',
    'enseignant',
  ])

  const cleanStudentId = clean(studentId)
  const cleanYearId = clean(academicYearId)
  if (!cleanStudentId || !cleanYearId) throw new Error('invalid')
  const cleanTerm = parseTerm(term)

  const admin = getAdmin()
  await assertStudentInSchool(schoolId, cleanStudentId)

  const { data: studentData, error: studentError } = await admin
    .from('students')
    .select('cycle')
    .eq('id', cleanStudentId)
    .eq('school_id', schoolId)
    .maybeSingle()
  if (studentError) throw studentError
  if (studentData?.cycle !== 'maternelle') throw new Error('not_maternelle')

  const { data: competenciesData, error: competenciesError } = await admin
    .from('maternelle_competencies')
    .select('id, domain, label')
    .eq('school_id', schoolId)
    .eq('is_active', true)
    .order('domain')
    .order('position')
  if (competenciesError) throw competenciesError

  const { data: assessmentsData, error: assessmentsError } = await admin
    .from('maternelle_assessments')
    .select('competency_id, level')
    .eq('school_id', schoolId)
    .eq('student_id', cleanStudentId)
    .eq('academic_year_id', cleanYearId)
    .eq('term', cleanTerm)
  if (assessmentsError) throw assessmentsError

  const levels = new Map<string, AcquisitionLevel>()
  for (const row of (assessmentsData ?? []) as AssessmentRow[]) {
    levels.set(row.competency_id, row.level)
  }

  const competencies: MaternelleCompetencyRow[] = (
    (competenciesData ?? []) as CompetencyRow[]
  ).map((row) => ({
    competencyId: row.id,
    domain: row.domain,
    label: row.label,
    level: levels.get(row.id) ?? null,
  }))

  const { data: absencesData, error: absencesError } = await admin.rpc(
    'bulletin_absences',
    { p_student: cleanStudentId, p_year: cleanYearId },
  )
  if (absencesError) throw absencesError

  const absencesRow = ((absencesData ?? []) as AbsencesRpcRow[])[0]

  return {
    competencies,
    assessedCount: competencies.filter(
      (competency) => competency.level !== null,
    ).length,
    totalCount: competencies.length,
    absences: {
      total: Number(absencesRow?.total ?? 0),
      justified: Number(absencesRow?.justified ?? 0),
    },
  }
}