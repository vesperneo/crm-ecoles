import type { SupabaseClient } from '@supabase/supabase-js'
import { beforeAll, expect, test } from 'vitest'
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
let classB: string
let classCollegeA: string
let studentA1: string
let studentA2: string
let studentCollegeA: string
let studentB: string
let enrollmentA: string
let enrollmentB: string
let enrollmentCollegeA: string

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

  const yA = await secA.client
    .from('academic_years')
    .insert({
      school_id: A,
      label: `2026-2027-${crypto.randomUUID()}`,
      starts_on: '2026-09-01',
      ends_on: '2027-06-30',
      is_current: true,
    })
    .select('id')
    .single()
  if (yA.error) throw yA.error
  yearA = yA.data.id as string

  const yB = await dirB.client
    .from('academic_years')
    .insert({
      school_id: B,
      label: `2026-2027-${crypto.randomUUID()}`,
      starts_on: '2026-09-01',
      ends_on: '2027-06-30',
      is_current: true,
    })
    .select('id')
    .single()
  if (yB.error) throw yB.error
  yearB = yB.data.id as string

  const cA = await secA.client
    .from('classes')
    .insert({
      school_id: A,
      academic_year_id: yearA,
      name: 'CE1 A',
      cycle: 'primaire',
      level: 'CE1',
    })
    .select('id')
    .single()
  if (cA.error) throw cA.error
  classA = cA.data.id as string

  const cCollege = await secA.client
    .from('classes')
    .insert({
      school_id: A,
      academic_year_id: yearA,
      name: '1AC A',
      cycle: 'college',
      level: '1AC',
    })
    .select('id')
    .single()
  if (cCollege.error) throw cCollege.error
  classCollegeA = cCollege.data.id as string

  const cB = await dirB.client
    .from('classes')
    .insert({
      school_id: B,
      academic_year_id: yearB,
      name: 'CE1 A',
      cycle: 'primaire',
      level: 'CE1',
    })
    .select('id')
    .single()
  if (cB.error) throw cB.error
  classB = cB.data.id as string

  const eA = await secA.client
    .from('enrollments')
    .insert({
      school_id: A,
      student_id: studentA1,
      class_id: classA,
      academic_year_id: yearA,
    })
    .select('id')
    .single()
  if (eA.error) throw eA.error
  enrollmentA = eA.data.id as string

  const eCollege = await secA.client
    .from('enrollments')
    .insert({
      school_id: A,
      student_id: studentCollegeA,
      class_id: classCollegeA,
      academic_year_id: yearA,
    })
    .select('id')
    .single()
  if (eCollege.error) throw eCollege.error
  enrollmentCollegeA = eCollege.data.id as string

  const eB = await dirB.client
    .from('enrollments')
    .insert({
      school_id: B,
      student_id: studentB,
      class_id: classB,
      academic_year_id: yearB,
    })
    .select('id')
    .single()
  if (eB.error) throw eB.error
  enrollmentB = eB.data.id as string
})

test('une inscription relie un élève à une classe', async () => {
  const { data, error } = await secA.client
    .from('enrollments')
    .select('student_id, class_id, status')
    .eq('id', enrollmentA)
  expect(error).toBeNull()
  expect(data).toEqual([
    { student_id: studentA1, class_id: classA, status: 'active' },
  ])
})

test('la direction de A ne voit pas les inscriptions de B', async () => {
  const { data, error } = await dirA.client
    .from('enrollments')
    .select('id, school_id')
  expect(error).toBeNull()
  expect(data?.every((row) => row.school_id === A)).toBe(true)
  expect(data?.some((row) => row.id === enrollmentB)).toBe(false)
})

test('un parent ne voit que les inscriptions de ses enfants', async () => {
  const { data, error } = await parentA.client
    .from('enrollments')
    .select('id')
  expect(error).toBeNull()
  expect(data).toEqual([{ id: enrollmentA }])

  const { data: other } = await parentOther.client
    .from('enrollments')
    .select('id')
  expect(other).toEqual([])
})

test('un élève connecté ne voit que sa propre inscription', async () => {
  const { data, error } = await studentAccount.client
    .from('enrollments')
    .select('id')
  expect(error).toBeNull()
  expect(data).toEqual([{ id: enrollmentCollegeA }])
})

test('un parent voit les classes de son école, pas celles d’une autre', async () => {
  const { data, error } = await parentA.client
    .from('classes')
    .select('id, school_id')
  expect(error).toBeNull()
  expect(data?.some((row) => row.id === classA)).toBe(true)
  expect(data?.some((row) => row.id === classCollegeA)).toBe(true)
  expect(data?.some((row) => row.id === classB)).toBe(false)
  expect(data?.every((row) => row.school_id === A)).toBe(true)
})

test('un enseignant ne peut pas inscrire un élève', async () => {
  const { error } = await teacherA.client.from('enrollments').insert({
    school_id: A,
    student_id: studentA2,
    class_id: classA,
    academic_year_id: yearA,
  })
  expect(error).not.toBeNull()
})

test('une école n’inscrit pas un élève d’une autre école', async () => {
  const { error } = await secA.client.from('enrollments').insert({
    school_id: A,
    student_id: studentB,
    class_id: classA,
    academic_year_id: yearA,
  })
  expect(error).not.toBeNull()
})

test('un élève ne peut avoir qu’une inscription par année', async () => {
  const { error } = await secA.client.from('enrollments').insert({
    school_id: A,
    student_id: studentA1,
    class_id: classCollegeA,
    academic_year_id: yearA,
  })
  expect(error).not.toBeNull()
})

test('le niveau de l’élève doit correspondre à la classe', async () => {
  const { error } = await secA.client.from('enrollments').insert({
    school_id: A,
    student_id: studentA2,
    class_id: classCollegeA,
    academic_year_id: yearA,
  })
  expect(error).not.toBeNull()
})

test('la base refuse deux années en cours dans une même école', async () => {
  const { error } = await admin.from('academic_years').insert({
    school_id: A,
    label: `2027-2028-${crypto.randomUUID()}`,
    is_current: true,
  })
  expect(error).not.toBeNull()
})
