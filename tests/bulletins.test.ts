import type { SupabaseClient } from '@supabase/supabase-js'
import { beforeAll, expect, test } from 'vitest'
import {
  generateBulletin,
  getBulletinSummary,
  validateBulletin,
} from '../lib/server/bulletins'
import { recordAttendance } from '../lib/server/attendance'
import { recordGrade } from '../lib/server/grades'
import { addGuardian, createStudent } from '../lib/server/students'
import { addMember, admin, createSchool, createUser } from './helpers'

type TestUser = { id: string; email: string; client: SupabaseClient }

type SubjectRpcRow = { subject: string; average: number | string }

let A: string
let B: string
let dirA: TestUser
let secA: TestUser
let teacherA: TestUser
let dirB: TestUser
let parentA: TestUser
let parentOther: TestUser
let studentAccount: TestUser
let yearA: string
let yearB: string
let classA: string
let classCollegeA: string
let classB: string
let studentA1: string
let studentA2: string
let studentCollegeA: string
let studentB: string
let bulletinA1: string
let bulletinA2: string
let bulletinCollege: string

async function insertYear(
  client: SupabaseClient,
  schoolId: string,
): Promise<string> {
  const { data, error } = await client
    .from('academic_years')
    .insert({
      school_id: schoolId,
      label: `2026-2027-${crypto.randomUUID()}`,
      starts_on: '2026-09-01',
      ends_on: '2027-06-30',
      is_current: true,
    })
    .select('id')
    .single()
  if (error) throw error
  return data.id as string
}

async function insertClass(
  client: SupabaseClient,
  schoolId: string,
  academicYearId: string,
  name: string,
  cycle: 'primaire' | 'college',
  level: string,
): Promise<string> {
  const { data, error } = await client
    .from('classes')
    .insert({
      school_id: schoolId,
      academic_year_id: academicYearId,
      name,
      cycle,
      level,
    })
    .select('id')
    .single()
  if (error) throw error
  return data.id as string
}

async function insertEnrollment(
  client: SupabaseClient,
  schoolId: string,
  studentId: string,
  classId: string,
  academicYearId: string,
): Promise<void> {
  const { error } = await client.from('enrollments').insert({
    school_id: schoolId,
    student_id: studentId,
    class_id: classId,
    academic_year_id: academicYearId,
  })
  if (error) throw error
}

beforeAll(async () => {
  A = await createSchool(`Ecole A ${crypto.randomUUID()}`)
  B = await createSchool(`Ecole B ${crypto.randomUUID()}`)
  dirA = await createUser(`dir-a-${crypto.randomUUID()}@test.ma`)
  secA = await createUser(`sec-a-${crypto.randomUUID()}@test.ma`)
  teacherA = await createUser(`ens-a-${crypto.randomUUID()}@test.ma`)
  dirB = await createUser(`dir-b-${crypto.randomUUID()}@test.ma`)
  parentA = await createUser(`parent-a-${crypto.randomUUID()}@test.ma`)
  parentOther = await createUser(`parent-o-${crypto.randomUUID()}@test.ma`)
  studentAccount = await createUser(`eleve-${crypto.randomUUID()}@test.ma`)

  await addMember(A, dirA.id, 'direction')
  await addMember(A, secA.id, 'secretariat')
  await addMember(A, teacherA.id, 'enseignant')
  await addMember(B, dirB.id, 'direction')

  const createdA1 = await createStudent(secA.id, A, {
    firstName: 'Lina',
    lastName: 'A1',
    cycle: 'primaire',
    level: 'CE1',
  })
  const createdA2 = await createStudent(secA.id, A, {
    firstName: 'Adam',
    lastName: 'A2',
    cycle: 'primaire',
    level: 'CE1',
  })
  const createdCollege = await createStudent(dirA.id, A, {
    firstName: 'Youssef',
    lastName: 'College',
    cycle: 'college',
    level: '1AC',
    email: studentAccount.email,
  })
  const createdB = await createStudent(dirB.id, B, {
    firstName: 'Sara',
    lastName: 'B1',
    cycle: 'primaire',
    level: 'CE1',
  })
  studentA1 = createdA1.studentId
  studentA2 = createdA2.studentId
  studentCollegeA = createdCollege.studentId
  studentB = createdB.studentId

  await addGuardian(dirA.id, A, studentA1, {
    firstName: 'Nadia',
    lastName: 'ParentA',
    email: parentA.email,
    relationship: 'mother',
  })
  await addGuardian(dirA.id, A, studentA2, {
    firstName: 'Karim',
    lastName: 'ParentOther',
    email: parentOther.email,
    relationship: 'father',
  })

  yearA = await insertYear(secA.client, A)
  yearB = await insertYear(dirB.client, B)
  classA = await insertClass(secA.client, A, yearA, 'CE1 A', 'primaire', 'CE1')
  classCollegeA = await insertClass(
    secA.client,
    A,
    yearA,
    '1AC A',
    'college',
    '1AC',
  )
  classB = await insertClass(dirB.client, B, yearB, 'CE1 A', 'primaire', 'CE1')

  await insertEnrollment(secA.client, A, studentA1, classA, yearA)
  await insertEnrollment(secA.client, A, studentA2, classA, yearA)
  await insertEnrollment(secA.client, A, studentCollegeA, classCollegeA, yearA)
  await insertEnrollment(dirB.client, B, studentB, classB, yearB)

  await recordGrade(teacherA.id, A, {
    classId: classA,
    academicYearId: yearA,
    studentId: studentA1,
    subject: 'Mathématiques',
    value: 10,
    coefficient: 1,
    term: 1,
  })
  await recordGrade(teacherA.id, A, {
    classId: classA,
    academicYearId: yearA,
    studentId: studentA1,
    subject: 'Mathématiques',
    value: 14,
    coefficient: 1,
    term: 1,
  })
  await recordGrade(teacherA.id, A, {
    classId: classA,
    academicYearId: yearA,
    studentId: studentA1,
    subject: 'Français',
    value: 16,
    coefficient: 2,
    term: 1,
  })
  await recordGrade(dirA.id, A, {
    classId: classCollegeA,
    academicYearId: yearA,
    studentId: studentCollegeA,
    subject: 'Arabe',
    value: 15,
    coefficient: 1,
    term: 2,
  })

  await recordAttendance(teacherA.id, A, {
    classId: classA,
    academicYearId: yearA,
    date: '2026-11-02',
    entries: [{ studentId: studentA1, status: 'absent' }],
  })
  await recordAttendance(teacherA.id, A, {
    classId: classA,
    academicYearId: yearA,
    date: '2026-11-03',
    entries: [{ studentId: studentA1, status: 'justified' }],
  })

  bulletinA1 = (
    await generateBulletin(secA.id, A, {
      studentId: studentA1,
      academicYearId: yearA,
      term: 1,
    })
  ).bulletinId
  bulletinA2 = (
    await generateBulletin(dirA.id, A, {
      studentId: studentA2,
      academicYearId: yearA,
      term: 1,
    })
  ).bulletinId
  bulletinCollege = (
    await generateBulletin(dirA.id, A, {
      studentId: studentCollegeA,
      academicYearId: yearA,
      term: 2,
    })
  ).bulletinId
})

test('la génération crée un brouillon', async () => {
  const result = await generateBulletin(secA.id, A, {
    studentId: studentA1,
    academicYearId: yearA,
    term: 2,
  })
  expect(result.status).toBe('draft')

  const { data, error } = await admin
    .from('bulletins')
    .select('student_id, academic_year_id, term, status')
    .eq('id', result.bulletinId)
  expect(error).toBeNull()
  expect(data).toEqual([
    {
      student_id: studentA1,
      academic_year_id: yearA,
      term: 2,
      status: 'draft',
    },
  ])
})

test('générer deux fois renvoie le même bulletin', async () => {
  const input = {
    studentId: studentA1,
    academicYearId: yearA,
    term: 2,
  }
  const first = await generateBulletin(secA.id, A, input)
  const second = await generateBulletin(secA.id, A, input)
  expect(second.bulletinId).toBe(first.bulletinId)
  expect(second.status).toBe('draft')
})

test('un enseignant ne génère pas de bulletin', async () => {
  await expect(
    generateBulletin(teacherA.id, A, {
      studentId: studentA1,
      academicYearId: yearA,
      term: 1,
    }),
  ).rejects.toThrow('forbidden')
})

test('le résumé agrège les notes et les absences', async () => {
  const summary = await getBulletinSummary(
    dirA.id,
    A,
    studentA1,
    yearA,
    1,
  )
  expect(summary.subjects).toEqual([
    {
      subject: 'Français',
      average: 16,
      coefficientSum: 2,
      gradesCount: 1,
    },
    {
      subject: 'Mathématiques',
      average: 12,
      coefficientSum: 2,
      gradesCount: 2,
    },
  ])
  expect(summary.overallAverage).toBe(14)
  expect(summary.absences).toEqual({ total: 2, justified: 1 })
})

test('la direction valide un bulletin', async () => {
  await validateBulletin(dirA.id, A, bulletinA1)

  const { data, error } = await admin
    .from('bulletins')
    .select('status, validated_by, validated_at')
    .eq('id', bulletinA1)
  expect(error).toBeNull()
  expect(data?.[0].status).toBe('validated')
  expect(data?.[0].validated_by).toBe(dirA.id)
  expect(data?.[0].validated_at).not.toBeNull()
})

test('un enseignant ne valide pas un bulletin', async () => {
  await expect(
    validateBulletin(teacherA.id, A, bulletinCollege),
  ).rejects.toThrow('forbidden')
})

test('revalider un bulletin validé est sans effet', async () => {
  await validateBulletin(dirA.id, A, bulletinA1)

  const { data, error } = await admin
    .from('bulletins')
    .select('status')
    .eq('id', bulletinA1)
  expect(error).toBeNull()
  expect(data?.[0].status).toBe('validated')
})

test('un parent voit le bulletin de son enfant', async () => {
  const { data, error } = await parentA.client
    .from('bulletins')
    .select('id, student_id')
  expect(error).toBeNull()
  expect(data).toHaveLength(2)
  expect(
    data?.every((row) => row.student_id === studentA1),
  ).toBe(true)
  expect(data?.some((row) => row.id === bulletinA1)).toBe(true)

  const { data: other } = await parentOther.client
    .from('bulletins')
    .select('id')
  expect(other).toEqual([{ id: bulletinA2 }])
})

test('un élève connecté voit son bulletin', async () => {
  const { data, error } = await studentAccount.client
    .from('bulletins')
    .select('id')
  expect(error).toBeNull()
  expect(data).toEqual([{ id: bulletinCollege }])
})

test('une école ne voit pas les bulletins d’une autre', async () => {
  const { data, error } = await dirB.client
    .from('bulletins')
    .select('school_id')
  expect(error).toBeNull()
  expect(data ?? []).toEqual([])
})

test('un élève d’une autre école est refusé', async () => {
  await expect(
    generateBulletin(dirA.id, A, {
      studentId: studentB,
      academicYearId: yearA,
      term: 1,
    }),
  ).rejects.toThrow('student_not_found')
})

test('un semestre invalide est refusé', async () => {
  await expect(
    generateBulletin(secA.id, A, {
      studentId: studentA1,
      academicYearId: yearA,
      term: 3,
    }),
  ).rejects.toThrow('invalid')
})

test("une année d'une autre école est refusée", async () => {
  await expect(
    generateBulletin(secA.id, A, {
      studentId: studentA1,
      academicYearId: yearB,
      term: 1,
    }),
  ).rejects.toThrow('invalid')
})

test('un parent obtient le résumé RPC de son enfant', async () => {
  const { data, error } = await parentA.client.rpc('bulletin_subjects', {
    p_student: studentA1,
    p_year: yearA,
    p_term: 1,
  })
  expect(error).toBeNull()
  expect(
    (data ?? []).map((row: SubjectRpcRow) => row.subject),
  ).toEqual(['Français', 'Mathématiques'])
  expect(
    (data ?? []).map((row: SubjectRpcRow) => Number(row.average)),
  ).toEqual([16, 12])

  const { data: other } = await parentOther.client.rpc('bulletin_subjects', {
    p_student: studentA1,
    p_year: yearA,
    p_term: 1,
  })
  expect(other ?? []).toEqual([])
})

test('un élève obtient son résumé RPC', async () => {
  const { data, error } = await studentAccount.client.rpc(
    'bulletin_subjects',
    {
      p_student: studentCollegeA,
      p_year: yearA,
      p_term: 2,
    },
  )
  expect(error).toBeNull()
  expect(
    (data ?? []).map((row: SubjectRpcRow) => row.subject),
  ).toEqual(['Arabe'])

  const { data: parentView } = await parentA.client.rpc('bulletin_subjects', {
    p_student: studentCollegeA,
    p_year: yearA,
    p_term: 2,
  })
  expect(parentView ?? []).toEqual([])
})