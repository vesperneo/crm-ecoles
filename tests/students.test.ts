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
let studentAccount: TestUser
let parentA: TestUser
let parentB: TestUser

beforeAll(async () => {
  A = await createSchool(`Ecole A ${crypto.randomUUID()}`)
  B = await createSchool(`Ecole B ${crypto.randomUUID()}`)
  dirA = await createUser(`dir-a-${crypto.randomUUID()}@test.ma`)
  secA = await createUser(`sec-a-${crypto.randomUUID()}@test.ma`)
  teacherA = await createUser(`ens-a-${crypto.randomUUID()}@test.ma`)
  dirB = await createUser(`dir-b-${crypto.randomUUID()}@test.ma`)
  studentAccount = await createUser(`eleve-${crypto.randomUUID()}@test.ma`)
  parentA = await createUser(`parent-a-${crypto.randomUUID()}@test.ma`)
  parentB = await createUser(`parent-b-${crypto.randomUUID()}@test.ma`)
  await addMember(A, dirA.id, 'direction')
  await addMember(A, secA.id, 'secretariat')
  await addMember(A, teacherA.id, 'enseignant')
  await addMember(B, dirB.id, 'direction')
})

test('un élève de collège reçoit un compte et le rôle eleve', async () => {
  const created = await createStudent(dirA.id, A, {
    firstName: 'Youssef',
    lastName: 'Alaoui',
    birthDate: '2012-05-01',
    cycle: 'college',
    level: '1AC',
    email: studentAccount.email,
  })
  expect(created.userId).toBe(studentAccount.id)

  const { data, error } = await studentAccount.client
    .from('students')
    .select('id, cycle')
    .eq('id', created.studentId)
  expect(error).toBeNull()
  expect(data).toEqual([{ id: created.studentId, cycle: 'college' }])

  const { data: roles } = await admin
    .from('memberships')
    .select('role')
    .eq('school_id', A)
    .eq('user_id', studentAccount.id)
  expect(roles).toEqual([{ role: 'eleve' }])
})

test('un élève de primaire n’a pas de compte et refuse un e-mail', async () => {
  const created = await createStudent(secA.id, A, {
    firstName: 'Salma',
    lastName: 'Bennani',
    birthDate: '2018-01-10',
    cycle: 'primaire',
    level: 'CE1',
  })
  expect(created.userId).toBeNull()

  const { data } = await admin
    .from('students')
    .select('user_id')
    .eq('id', created.studentId)
    .single()
  expect(data?.user_id).toBeNull()

  await expect(
    createStudent(secA.id, A, {
      firstName: 'Salma',
      lastName: 'Bennani',
      cycle: 'primaire',
      level: 'CE2',
      email: studentAccount.email,
    }),
  ).rejects.toThrow('account_forbidden_for_primaire')
})

test('la base refuse un compte élève pour un élève de primaire', async () => {
  const { error } = await admin.from('students').insert({
    school_id: A,
    first_name: 'Nour',
    last_name: 'Test',
    cycle: 'primaire',
    level: 'CP',
    user_id: studentAccount.id,
  })
  expect(error).not.toBeNull()
})

test('un enseignant ne peut ni créer un élève ni ajouter un responsable', async () => {
  const student = await createStudent(secA.id, A, {
    firstName: 'Omar',
    lastName: 'Idrissi',
    cycle: 'primaire',
    level: 'CE2',
  })

  await expect(
    createStudent(teacherA.id, A, {
      firstName: 'Omar',
      lastName: 'Idrissi',
      cycle: 'primaire',
      level: 'CE2',
    }),
  ).rejects.toThrow('forbidden')

  await expect(
    addGuardian(teacherA.id, A, student.studentId, {
      firstName: 'Karim',
      lastName: 'Idrissi',
      email: parentA.email,
      relationship: 'father',
    }),
  ).rejects.toThrow('forbidden')
})

test('un parent ne voit que ses enfants et son propre dossier', async () => {
  const childA = await createStudent(secA.id, A, {
    firstName: 'Lina',
    lastName: 'ParentA',
    cycle: 'primaire',
    level: 'CP',
  })
  const otherChildA = await createStudent(secA.id, A, {
    firstName: 'Adam',
    lastName: 'Autre',
    cycle: 'primaire',
    level: 'CP',
  })
  const childB = await createStudent(dirB.id, B, {
    firstName: 'Sara',
    lastName: 'ParentB',
    cycle: 'primaire',
    level: 'CP',
  })

  const added = await addGuardian(dirA.id, A, childA.studentId, {
    firstName: 'Nadia',
    lastName: 'ParentA',
    email: parentA.email,
    phone: '+212600000001',
    relationship: 'mother',
  })
  expect(added.userId).toBe(parentA.id)

  await addGuardian(dirB.id, B, childB.studentId, {
    firstName: 'Hassan',
    lastName: 'ParentB',
    email: parentB.email,
    relationship: 'father',
  })

  const { data: students, error } = await parentA.client
    .from('students')
    .select('id')
  expect(error).toBeNull()
  expect(students).toEqual([{ id: childA.studentId }])

  const { data: guardians } = await parentA.client
    .from('guardians')
    .select('id')
  expect(guardians).toEqual([{ id: added.guardianId }])

  const { data: links } = await parentA.client
    .from('student_guardians')
    .select('student_id, guardian_id')
  expect(links).toEqual([
    { student_id: childA.studentId, guardian_id: added.guardianId },
  ])

  expect(childA.studentId).not.toBe(otherChildA.studentId)
})

test('la direction de A ne voit pas les élèves de B', async () => {
  const childB = await createStudent(dirB.id, B, {
    firstName: 'Ines',
    lastName: 'EcoleB',
    cycle: 'primaire',
    level: 'CE1',
  })

  const { data, error } = await dirA.client
    .from('students')
    .select('id, school_id')
  expect(error).toBeNull()
  expect(data?.every((row) => row.school_id === A)).toBe(true)
  expect(data?.some((row) => row.id === childB.studentId)).toBe(false)
})

test('un élève connecté ne voit que sa propre fiche', async () => {
  const { data, error } = await studentAccount.client
    .from('students')
    .select('user_id')
  expect(error).toBeNull()
  expect(data).toEqual([{ user_id: studentAccount.id }])
})

test('un parent ne peut pas créer d’élève', async () => {
  const { error } = await parentA.client.from('students').insert({
    school_id: A,
    first_name: 'Interdit',
    last_name: 'Parent',
    cycle: 'primaire',
    level: 'CP',
  })
  expect(error).not.toBeNull()
})
