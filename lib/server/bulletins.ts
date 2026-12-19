import { assertActiveSchoolStaff, getAdmin } from './admin'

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

type SubjectRpcRow = {
  subject: string
  average: number | string
  coefficient_sum: number | string
  grades_count: number
}

type AbsencesRpcRow = { total: number; justified: number }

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

async function assertStudentInSchool(
  admin: ReturnType<typeof getAdmin>,
  schoolId: string,
  studentId: string,
): Promise<void> {
  const { data, error } = await admin
    .from('students')
    .select('id')
    .eq('id', studentId)
    .eq('school_id', schoolId)
    .maybeSingle()
  if (error) throw error
  if (!data) throw new Error('student_not_found')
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
  await assertStudentInSchool(admin, schoolId, studentId)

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
    .select('id, status')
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
  await assertStudentInSchool(admin, schoolId, cleanStudentId)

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