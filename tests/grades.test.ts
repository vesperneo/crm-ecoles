import type { SupabaseClient } from '@supabase/supabase-js'
import { beforeAll, expect, test } from 'vitest'
import { recordGrade } from '../lib/server/grades'
import { addGuardian, createStudent } from '../lib/server/students'
import { addMember, admin, createSchool, createUser } from './helpers'

type TestUser = { id: string; email: string; client: SupabaseClient }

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
    value: 14.5,
    coefficient: 2,
    term: 1,
  })
  await recordGrade(teacherA.id, A, {
    classId: classA,
    academicYearId: yearA,
    studentId: studentA2,
    subject: 'Français',
    value: 10,
    term: 1,
  })
  await recordGrade(dirA.id, A, {
    classId: classCollegeA,
    academicYearId: yearA,
    studentId: studentCollegeA,
    subject: 'Physique',
    value: 16,
    term: 2,
  })
})

test('un enseignant saisit une note', async () => {
  const result = await recordGrade(teacherA.id, A, {
    classId: classA,
    academicYearId: yearA,
    studentId: studentA1,
    subject: 'Anglais',
    value: 12.5,
    term: 1,
  })
  expect(result.gradeId).toBeTruthy()

  const { data, error } = await admin
    .from('grades')
    .select('subject, value, coefficient, term, recorded_by')
    .eq('id', result.gradeId)
  expect(error).toBeNull()
  expect(data).toEqual([
    {
      subject: 'Anglais',
      value: 12.5,
      coefficient: 1,
      term: 1,
      recorded_by: teacherA.id,
    },
  ])
})

test('la direction saisit une note au collège', async () => {
  const result = await recordGrade(dirA.id, A, {
    classId: classCollegeA,
    academicYearId: yearA,
    studentId: studentCollegeA,
    subject: 'Histoire',
    value: 15,
    coefficient: 2,
    term: 1,
  })

  const { data, error } = await admin
    .from('grades')
    .select('subject, value, coefficient')
    .eq('id', result.gradeId)
  expect(error).toBeNull()
  expect(data).toEqual([
    { subject: 'Histoire', value: 15, coefficient: 2 },
  ])
})

test('une note hors barème est refusée', async () => {
  const base = {
    classId: classA,
    academicYearId: yearA,
    studentId: studentA1,
    subject: 'Mathématiques',
  }

  await expect(
    recordGrade(teacherA.id, A, { ...base, value: 21, term: 1 }),
  ).rejects.toThrow('invalid')
  await expect(
    recordGrade(teacherA.id, A, { ...base, value: -1, term: 1 }),
  ).rejects.toThrow('invalid')
  await expect(
    recordGrade(teacherA.id, A, { ...base, value: 12, coefficient: 0, term: 1 }),
  ).rejects.toThrow('invalid')
  await expect(
    recordGrade(teacherA.id, A, { ...base, value: 12, term: 3 }),
  ).rejects.toThrow('invalid')
  await expect(
    recordGrade(teacherA.id, A, { ...base, subject: '   ', value: 12, term: 1 }),
  ).rejects.toThrow('invalid')
})

test('un élève non inscrit dans la classe est refusé', async () => {
  await expect(
    recordGrade(teacherA.id, A, {
      classId: classA,
      academicYearId: yearA,
      studentId: studentCollegeA,
      subject: 'Mathématiques',
      value: 12,
      term: 1,
    }),
  ).rejects.toThrow('not_enrolled')
})

test('un élève d’une autre école est refusé', async () => {
  await expect(
    recordGrade(teacherA.id, A, {
      classId: classA,
      academicYearId: yearA,
      studentId: studentB,
      subject: 'Mathématiques',
      value: 12,
      term: 1,
    }),
  ).rejects.toThrow('not_enrolled')
})

test('le secrétariat est en lecture seule', async () => {
  await expect(
    recordGrade(secA.id, A, {
      classId: classA,
      academicYearId: yearA,
      studentId: studentA1,
      subject: 'Mathématiques',
      value: 12,
      term: 1,
    }),
  ).rejects.toThrow('forbidden')

  const { error } = await secA.client.from('grades').insert({
    school_id: A,
    student_id: studentA1,
    class_id: classA,
    academic_year_id: yearA,
    subject: 'Mathématiques',
    value: 12,
    term: 1,
  })
  expect(error).not.toBeNull()
})

test('un parent ne voit que les notes de son enfant', async () => {
  const { data, error } = await parentA.client
    .from('grades')
    .select('student_id, subject')
  expect(error).toBeNull()
  expect(
    data?.every((row) => row.student_id === studentA1),
  ).toBe(true)
  expect(data?.some((row) => row.subject === 'Mathématiques')).toBe(true)

  const { data: other } = await parentOther.client
    .from('grades')
    .select('student_id, subject')
  expect(
    other?.every((row) => row.student_id === studentA2),
  ).toBe(true)
  expect(other).toEqual([{ student_id: studentA2, subject: 'Français' }])
})

test('un élève connecté ne voit que ses propres notes', async () => {
  const { data, error } = await studentAccount.client
    .from('grades')
    .select('student_id, subject')
  expect(error).toBeNull()
  expect(
    data?.every((row) => row.student_id === studentCollegeA),
  ).toBe(true)
  expect(data?.some((row) => row.subject === 'Physique')).toBe(true)
})

test('une école ne voit pas les notes d’une autre', async () => {
  const { data, error } = await dirB.client
    .from('grades')
    .select('school_id')
  expect(error).toBeNull()
  expect(data ?? []).toEqual([])
})