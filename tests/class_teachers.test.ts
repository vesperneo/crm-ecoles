import type { SupabaseClient } from '@supabase/supabase-js'
import { beforeAll, expect, test } from 'vitest'
import { addMember, admin, createSchool, createUser } from './helpers'

let A: string
let B: string
let dirA: { id: string; client: SupabaseClient }
let secA: { id: string; client: SupabaseClient }
let teacherA: { id: string; client: SupabaseClient }
let teacherA2: { id: string; client: SupabaseClient }
let teacherB: { id: string; client: SupabaseClient }
let dirB: { id: string; client: SupabaseClient }
let outsider: { id: string; client: SupabaseClient }
let yearA: string
let yearB: string
let classA: string
let classA2: string
let classB: string

async function insertYear(schoolId: string): Promise<string> {
  const { data, error } = await admin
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
  schoolId: string,
  academicYearId: string,
  name: string,
): Promise<string> {
  const { data, error } = await admin
    .from('classes')
    .insert({
      school_id: schoolId,
      academic_year_id: academicYearId,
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
  B = await createSchool(`Ecole B ${crypto.randomUUID()}`)

  const dirAUser = await createUser(`dir-a-${crypto.randomUUID()}@test.ma`)
  const secAUser = await createUser(`sec-a-${crypto.randomUUID()}@test.ma`)
  const teacherAUser = await createUser(`ens-a-${crypto.randomUUID()}@test.ma`)
  const teacherA2User = await createUser(
    `ens-a2-${crypto.randomUUID()}@test.ma`,
  )
  const teacherBUser = await createUser(`ens-b-${crypto.randomUUID()}@test.ma`)
  const dirBUser = await createUser(`dir-b-${crypto.randomUUID()}@test.ma`)
  const outsiderUser = await createUser(`out-${crypto.randomUUID()}@test.ma`)
  dirA = dirAUser
  secA = secAUser
  teacherA = teacherAUser
  teacherA2 = teacherA2User
  teacherB = teacherBUser
  dirB = dirBUser
  outsider = outsiderUser

  await addMember(A, dirA.id, 'direction')
  await addMember(A, secA.id, 'secretariat')
  await addMember(A, teacherA.id, 'enseignant')
  await addMember(A, teacherA2.id, 'enseignant')
  await addMember(B, dirB.id, 'direction')
  await addMember(B, teacherB.id, 'enseignant')

  yearA = await insertYear(A)
  yearB = await insertYear(B)
  classA = await insertClass(A, yearA, '4AP A')
  classA2 = await insertClass(A, yearA, '4AP B')
  classB = await insertClass(B, yearB, '4AP A')
})

test('la direction affecte un enseignant à une classe', async () => {
  const { data, error } = await dirA.client
    .from('class_teachers')
    .insert({
      school_id: A,
      class_id: classA,
      academic_year_id: yearA,
      teacher_user_id: teacherA.id,
      subject: 'Mathématiques',
    })
    .select('id, subject')
    .single()
  expect(error).toBeNull()
  expect(data?.subject).toBe('Mathématiques')

  const { data: row } = await admin
    .from('class_teachers')
    .select('subject, class_id')
    .eq('id', data?.id as string)
    .single()
  expect(row).toEqual({ subject: 'Mathématiques', class_id: classA })
})

test('le secrétariat affecte un enseignant sans matière', async () => {
  const { data, error } = await secA.client
    .from('class_teachers')
    .insert({
      school_id: A,
      class_id: classA2,
      academic_year_id: yearA,
      teacher_user_id: teacherA2.id,
      subject: null,
    })
    .select('id, subject')
    .single()
  expect(error).toBeNull()
  expect(data?.subject).toBeNull()
})

test('un enseignant ne peut pas écrire', async () => {
  const { data, error } = await teacherA.client
    .from('class_teachers')
    .insert({
      school_id: A,
      class_id: classA,
      academic_year_id: yearA,
      teacher_user_id: teacherA2.id,
      subject: 'Histoire',
    })
    .select('id')
  expect(error).not.toBeNull()
  expect(data ?? []).toEqual([])
})

test('un utilisateur non-membre de l’école est refusé', async () => {
  const { error } = await dirA.client
    .from('class_teachers')
    .insert({
      school_id: A,
      class_id: classA,
      academic_year_id: yearA,
      teacher_user_id: outsider.id,
      subject: 'Sport',
    })
  expect(error).not.toBeNull()
  expect(error?.message).toContain('invalid_teacher')
})

test('un doublon (même classe, même année, même enseignant) est refusé', async () => {
  const { error } = await dirA.client
    .from('class_teachers')
    .insert({
      school_id: A,
      class_id: classA,
      academic_year_id: yearA,
      teacher_user_id: teacherA.id,
      subject: 'Physique',
    })
  expect(error).not.toBeNull()
  expect(error?.message.toLowerCase()).toContain('duplicate')
})

test('un enseignant voit ses propres affectations seulement', async () => {
  const { data, error } = await teacherA.client
    .from('class_teachers')
    .select('teacher_user_id, class_id')
  expect(error).toBeNull()
  expect(data).toHaveLength(1)
  expect(data?.[0].teacher_user_id).toBe(teacherA.id)
  expect(data?.[0].class_id).toBe(classA)
})

test('la direction voit toutes les affectations de son école', async () => {
  const { data, error } = await dirA.client
    .from('class_teachers')
    .select('school_id')
  expect(error).toBeNull()
  expect(data).toHaveLength(2)
  expect(data?.every((row) => row.school_id === A)).toBe(true)
})

test('isolement entre écoles', async () => {
  const { error: insertError } = await dirB.client
    .from('class_teachers')
    .insert({
      school_id: B,
      class_id: classB,
      academic_year_id: yearB,
      teacher_user_id: teacherB.id,
      subject: 'Arabe',
    })
  expect(insertError).toBeNull()

  const { data: bRows } = await dirB.client
    .from('class_teachers')
    .select('school_id')
  expect(bRows).toHaveLength(1)
  expect(bRows?.[0].school_id).toBe(B)

  const { data: aRows } = await dirA.client
    .from('class_teachers')
    .select('school_id')
  expect(aRows).toHaveLength(2)
  expect(aRows?.every((row) => row.school_id === A)).toBe(true)
})