import type { SupabaseClient } from '@supabase/supabase-js'
import { beforeAll, expect, test } from 'vitest'
import { createHomework } from '../lib/server/homework'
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

let homeworkClassA: string
let homeworkCollegeA: string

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

  homeworkClassA = (
    await createHomework(teacherA.id, A, {
      classId: classA,
      academicYearId: yearA,
      title: 'Devoir CE1',
      description: 'Exercices page 12',
      dueDate: '2026-10-10',
    })
  ).homeworkId

  homeworkCollegeA = (
    await createHomework(dirA.id, A, {
      classId: classCollegeA,
      academicYearId: yearA,
      title: 'Devoir 1AC',
    })
  ).homeworkId
})

test('un enseignant crée un devoir pour sa classe', async () => {
  const result = await createHomework(teacherA.id, A, {
    classId: classA,
    academicYearId: yearA,
    title: 'Dictée',
    dueDate: '2026-10-12',
  })
  expect(result.homeworkId).toBeTruthy()

  const { data, error } = await admin
    .from('homework')
    .select('title, description, due_date, created_by')
    .eq('id', result.homeworkId)
  expect(error).toBeNull()
  expect(data).toEqual([
    {
      title: 'Dictée',
      description: null,
      due_date: '2026-10-12',
      created_by: teacherA.id,
    },
  ])
})

test('un titre vide ou une date invalide est refusé', async () => {
  await expect(
    createHomework(teacherA.id, A, {
      classId: classA,
      academicYearId: yearA,
      title: '   ',
    }),
  ).rejects.toThrow('invalid')

  await expect(
    createHomework(teacherA.id, A, {
      classId: classA,
      academicYearId: yearA,
      title: 'Dictée',
      dueDate: '12/10/2026',
    }),
  ).rejects.toThrow('invalid')
})

test('une classe d’une autre école est refusée', async () => {
  await expect(
    createHomework(teacherA.id, A, {
      classId: classB,
      academicYearId: yearA,
      title: 'Dictée',
    }),
  ).rejects.toThrow('invalid')
})

test('le secrétariat est en lecture seule', async () => {
  await expect(
    createHomework(secA.id, A, {
      classId: classA,
      academicYearId: yearA,
      title: 'Dictée',
    }),
  ).rejects.toThrow('forbidden')

  const { error } = await secA.client.from('homework').insert({
    school_id: A,
    class_id: classA,
    academic_year_id: yearA,
    title: 'Dictée',
  })
  expect(error).not.toBeNull()
})

test('un parent voit les devoirs de la classe de son enfant', async () => {
  const expected = ['Devoir CE1', 'Dictée'].sort()

  const { data, error } = await parentA.client
    .from('homework')
    .select('title')
  expect(error).toBeNull()
  expect((data ?? []).map((row) => row.title).sort()).toEqual(expected)

  const { data: other } = await parentOther.client
    .from('homework')
    .select('title')
  expect((other ?? []).map((row) => row.title).sort()).toEqual(expected)
})

test('un élève connecté voit les devoirs de sa classe', async () => {
  const { data, error } = await studentAccount.client
    .from('homework')
    .select('title')
  expect(error).toBeNull()
  expect(data).toEqual([{ title: 'Devoir 1AC' }])
})

test('une école ne voit pas les devoirs d’une autre', async () => {
  const { data, error } = await dirB.client
    .from('homework')
    .select('school_id')
  expect(error).toBeNull()
  expect(data ?? []).toEqual([])
})