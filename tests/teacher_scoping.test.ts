import type { SupabaseClient } from '@supabase/supabase-js'
import { beforeAll, expect, test } from 'vitest'
import { addGuardian, createStudent } from '../lib/server/students'
import { addMember, admin, createSchool, createUser } from './helpers'

let A: string
let dirA: { id: string; client: SupabaseClient }
let assigned: { id: string; client: SupabaseClient }
let unassigned: { id: string; client: SupabaseClient }
let parentA: { id: string; client: SupabaseClient }
let yearA: string
let classA1: string
let classA2: string
let student1: string
let student2: string

async function insertClass(name: string): Promise<string> {
  const { data, error } = await admin
    .from('classes')
    .insert({
      school_id: A,
      academic_year_id: yearA,
      name,
      cycle: 'primaire',
      level: '4AP',
    })
    .select('id')
    .single()
  if (error) throw error
  return data.id as string
}

beforeAll(async () => {
  A = await createSchool(`Ecole A ${crypto.randomUUID()}`)

  const dirUser = await createUser(`dir-a-${crypto.randomUUID()}@test.ma`)
  const assignedUser = await createUser(`ens-a1-${crypto.randomUUID()}@test.ma`)
  const unassignedUser = await createUser(
    `ens-a2-${crypto.randomUUID()}@test.ma`,
  )
  const parentUser = await createUser(`parent-a-${crypto.randomUUID()}@test.ma`)
  dirA = dirUser
  assigned = assignedUser
  unassigned = unassignedUser
  parentA = parentUser

  await addMember(A, dirA.id, 'direction')
  await addMember(A, assigned.id, 'enseignant')
  await addMember(A, unassigned.id, 'enseignant')

  const { data: year, error: yearError } = await admin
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
  if (yearError) throw yearError
  yearA = year.id as string

  classA1 = await insertClass('4AP A')
  classA2 = await insertClass('4AP B')

  student1 = (
    await createStudent(dirA.id, A, {
      firstName: 'Lina',
      lastName: 'Benali',
      cycle: 'primaire',
      level: '4AP',
    })
  ).studentId
  student2 = (
    await createStudent(dirA.id, A, {
      firstName: 'Omar',
      lastName: 'Alaoui',
      cycle: 'primaire',
      level: '4AP',
    })
  ).studentId

  for (const [sid, cid] of [
    [student1, classA1],
    [student2, classA2],
  ] as const) {
    const { error } = await admin.from('enrollments').insert({
      school_id: A,
      student_id: sid,
      class_id: cid,
      academic_year_id: yearA,
    })
    if (error) throw error
  }

  // parentA is the guardian of student1.
  await addGuardian(dirA.id, A, student1, {
    firstName: 'Nadia',
    lastName: 'Benali',
    email: parentUser.email,
    relationship: 'mother',
  })

  // assigned teacher → classA1 only.
  const { error: assignError } = await admin.from('class_teachers').insert({
    school_id: A,
    class_id: classA1,
    academic_year_id: yearA,
    teacher_user_id: assigned.id,
    subject: 'Mathématiques',
  })
  if (assignError) throw assignError

  // Seed one grade + one timetable entry per class.
  for (const [sid, cid] of [
    [student1, classA1],
    [student2, classA2],
  ] as const) {
    const { error: gradeError } = await admin.from('grades').insert({
      school_id: A,
      class_id: cid,
      academic_year_id: yearA,
      student_id: sid,
      subject: 'Mathématiques',
      value: 15,
      coefficient: 1,
      term: 1,
    })
    if (gradeError) throw gradeError

    const { error: ttError } = await admin.from('timetable_entries').insert({
      school_id: A,
      class_id: cid,
      academic_year_id: yearA,
      day_of_week: 1,
      period: 1,
      subject: 'Mathématiques',
    })
    if (ttError) throw ttError
  }
})

test('un enseignant affecté ne voit que les notes de sa classe', async () => {
  const { data, error } = await assigned.client
    .from('grades')
    .select('class_id')
  expect(error).toBeNull()
  expect(data).toHaveLength(1)
  expect(data?.[0].class_id).toBe(classA1)
})

test('un enseignant non affecté ne voit aucune note', async () => {
  const { data, error } = await unassigned.client
    .from('grades')
    .select('class_id')
  expect(error).toBeNull()
  expect(data ?? []).toEqual([])
})

test('un enseignant affecté ne voit que sa classe', async () => {
  const { data, error } = await assigned.client.from('classes').select('id')
  expect(error).toBeNull()
  expect(data).toHaveLength(1)
  expect(data?.[0].id).toBe(classA1)

  const { data: none } = await unassigned.client
    .from('classes')
    .select('id')
  expect(none ?? []).toEqual([])
})

test("un enseignant affecté voit l'emploi du temps de sa classe", async () => {
  const { data, error } = await assigned.client
    .from('timetable_entries')
    .select('class_id')
  expect(error).toBeNull()
  expect(data).toHaveLength(1)
  expect(data?.[0].class_id).toBe(classA1)
})

test('la direction voit toutes les notes', async () => {
  const { data, error } = await dirA.client
    .from('grades')
    .select('class_id')
  expect(error).toBeNull()
  expect(data).toHaveLength(2)
  const classIds = new Set(data?.map((row) => row.class_id))
  expect(classIds.has(classA1)).toBe(true)
  expect(classIds.has(classA2)).toBe(true)
})

test('un parent voit les notes de son enfant seulement', async () => {
  const { data, error } = await parentA.client
    .from('grades')
    .select('student_id')
  expect(error).toBeNull()
  expect(data).toHaveLength(1)
  expect(data?.[0].student_id).toBe(student1)
})

test('un enseignant affecté saisit une note pour sa classe', async () => {
  const { error } = await assigned.client.from('grades').insert({
    school_id: A,
    class_id: classA1,
    academic_year_id: yearA,
    student_id: student1,
    subject: 'Français',
    value: 14,
    coefficient: 1,
    term: 1,
    recorded_by: assigned.id,
  })
  expect(error).toBeNull()
})

test('un enseignant affecté ne peut pas saisir une note pour une autre classe', async () => {
  const { error } = await assigned.client.from('grades').insert({
    school_id: A,
    class_id: classA2,
    academic_year_id: yearA,
    student_id: student2,
    subject: 'Français',
    value: 14,
    coefficient: 1,
    term: 1,
    recorded_by: assigned.id,
  })
  expect(error).not.toBeNull()
})