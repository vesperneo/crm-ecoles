import type { SupabaseClient } from '@supabase/supabase-js'
import { beforeAll, expect, test } from 'vitest'
import { recordAttendance } from '../lib/server/attendance'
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

  await recordAttendance(teacherA.id, A, {
    classId: classA,
    academicYearId: yearA,
    date: '2026-10-05',
    entries: [
      { studentId: studentA1, status: 'absent' },
      { studentId: studentA2, status: 'justified', notes: 'malade' },
    ],
  })
  await recordAttendance(dirA.id, A, {
    classId: classCollegeA,
    academicYearId: yearA,
    date: '2026-10-05',
    entries: [{ studentId: studentCollegeA, status: 'absent' }],
  })
})

test('un enseignant enregistre les absences d’une classe', async () => {
  const result = await recordAttendance(teacherA.id, A, {
    classId: classA,
    academicYearId: yearA,
    date: '2026-10-06',
    entries: [
      { studentId: studentA1, status: 'absent' },
      { studentId: studentA2, status: 'justified', notes: 'rendez-vous' },
    ],
  })
  expect(result).toEqual({ recorded: 2 })

  const { data, error } = await admin
    .from('attendance')
    .select('student_id, status, notes, recorded_by, academic_date')
    .eq('school_id', A)
    .eq('academic_date', '2026-10-06')
  expect(error).toBeNull()
  expect(data).toHaveLength(2)
  expect(data?.find((row) => row.student_id === studentA1)).toEqual({
    student_id: studentA1,
    status: 'absent',
    notes: null,
    recorded_by: teacherA.id,
    academic_date: '2026-10-06',
  })
  expect(data?.find((row) => row.student_id === studentA2)).toEqual({
    student_id: studentA2,
    status: 'justified',
    notes: 'rendez-vous',
    recorded_by: teacherA.id,
    academic_date: '2026-10-06',
  })
})

test('enregistrer à nouveau remplace les absences du jour', async () => {
  const date = '2026-10-07'
  await recordAttendance(teacherA.id, A, {
    classId: classA,
    academicYearId: yearA,
    date,
    entries: [
      { studentId: studentA1, status: 'absent' },
      { studentId: studentA2, status: 'absent' },
    ],
  })
  const replaced = await recordAttendance(teacherA.id, A, {
    classId: classA,
    academicYearId: yearA,
    date,
    entries: [{ studentId: studentA1, status: 'justified' }],
  })
  expect(replaced).toEqual({ recorded: 1 })

  const { data, error } = await admin
    .from('attendance')
    .select('student_id, status')
    .eq('school_id', A)
    .eq('academic_date', date)
  expect(error).toBeNull()
  expect(data).toEqual([{ student_id: studentA1, status: 'justified' }])
})

test('un élève non inscrit dans la classe est refusé', async () => {
  await expect(
    recordAttendance(teacherA.id, A, {
      classId: classA,
      academicYearId: yearA,
      date: '2026-10-08',
      entries: [{ studentId: studentCollegeA, status: 'absent' }],
    }),
  ).rejects.toThrow('not_enrolled')
})

test('un élève d’une autre école est refusé', async () => {
  await expect(
    recordAttendance(teacherA.id, A, {
      classId: classA,
      academicYearId: yearA,
      date: '2026-10-08',
      entries: [{ studentId: studentB, status: 'absent' }],
    }),
  ).rejects.toThrow('not_enrolled')
})

test('le secrétariat est en lecture seule', async () => {
  await expect(
    recordAttendance(secA.id, A, {
      classId: classA,
      academicYearId: yearA,
      date: '2026-10-09',
      entries: [{ studentId: studentA1, status: 'absent' }],
    }),
  ).rejects.toThrow('forbidden')

  const { error } = await secA.client.from('attendance').insert({
    school_id: A,
    student_id: studentA1,
    class_id: classA,
    academic_year_id: yearA,
    academic_date: '2026-10-09',
    status: 'absent',
  })
  expect(error).not.toBeNull()
})

test('une date invalide est refusée', async () => {
  await expect(
    recordAttendance(teacherA.id, A, {
      classId: classA,
      academicYearId: yearA,
      date: '05/10/2026',
      entries: [{ studentId: studentA1, status: 'absent' }],
    }),
  ).rejects.toThrow('invalid')

  await expect(
    recordAttendance(teacherA.id, A, {
      classId: classA,
      academicYearId: yearA,
      date: '2026-10-10',
      entries: [],
    }),
  ).rejects.toThrow('invalid')
})

test('un parent ne voit que les absences de son enfant', async () => {
  const { data, error } = await parentA.client
    .from('attendance')
    .select('student_id, academic_date')
    .eq('academic_date', '2026-10-05')
  expect(error).toBeNull()
  expect(data).toEqual([
    { student_id: studentA1, academic_date: '2026-10-05' },
  ])

  const { data: other } = await parentOther.client
    .from('attendance')
    .select('student_id, academic_date')
    .eq('academic_date', '2026-10-05')
  expect(other).toEqual([
    { student_id: studentA2, academic_date: '2026-10-05' },
  ])
})

test('un élève connecté ne voit que ses propres absences', async () => {
  const { data, error } = await studentAccount.client
    .from('attendance')
    .select('student_id')
  expect(error).toBeNull()
  expect(data).toEqual([{ student_id: studentCollegeA }])
})

test('une école ne voit pas les absences d’une autre', async () => {
  const { data, error } = await dirB.client
    .from('attendance')
    .select('school_id')
  expect(error).toBeNull()
  expect(data ?? []).toEqual([])
})

// --- Lot 19 : absences → notifications aux responsables ---

type NotifRow = {
  title: string
  body: string | null
  payload: { academic_date?: string }
}

test('absence enregistrée → notification au responsable', async () => {
  const date = '2026-10-20'
  await recordAttendance(teacherA.id, A, {
    classId: classA,
    academicYearId: yearA,
    date,
    entries: [{ studentId: studentA1, status: 'absent' }],
  })

  const { data, error } = await admin
    .from('notifications')
    .select('title, body, payload')
    .eq('school_id', A)
    .eq('user_id', parentA.id)
    .eq('type', 'absence_recorded')
  expect(error).toBeNull()
  const rows = (data ?? []) as unknown as NotifRow[]
  const forDate = rows.find((n) => n.payload.academic_date === date)
  expect(forDate).toBeDefined()
  expect(forDate?.title).toContain('A1') // studentA1 : lastName « A1 »
  expect(forDate?.body).toContain(date)
})

test('ré-enregistrer la même absence ne notifie pas deux fois', async () => {
  const date = '2026-10-21'
  const entries = [{ studentId: studentA1, status: 'absent' as const }]
  await recordAttendance(teacherA.id, A, {
    classId: classA,
    academicYearId: yearA,
    date,
    entries,
  })
  await recordAttendance(teacherA.id, A, {
    classId: classA,
    academicYearId: yearA,
    date,
    entries,
  })

  const { data } = await admin
    .from('notifications')
    .select('payload')
    .eq('school_id', A)
    .eq('user_id', parentA.id)
    .eq('type', 'absence_recorded')
  const rows = (data ?? []) as unknown as NotifRow[]
  const forDate = rows.filter((n) => n.payload.academic_date === date)
  expect(forDate.length).toBe(1)
})

test('absence justifiée → pas de notification', async () => {
  const date = '2026-10-22'
  await recordAttendance(teacherA.id, A, {
    classId: classA,
    academicYearId: yearA,
    date,
    entries: [{ studentId: studentA2, status: 'justified', notes: 'rdv' }],
  })

  const { data } = await admin
    .from('notifications')
    .select('payload')
    .eq('school_id', A)
    .eq('user_id', parentOther.id)
    .eq('type', 'absence_recorded')
  const rows = (data ?? []) as unknown as NotifRow[]
  const forDate = rows.filter((n) => n.payload.academic_date === date)
  expect(forDate.length).toBe(0)
})