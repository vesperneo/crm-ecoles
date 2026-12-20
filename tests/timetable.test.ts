import type { SupabaseClient } from '@supabase/supabase-js'
import { beforeAll, expect, test } from 'vitest'
import {
  addTimetableEntry,
  removeTimetableEntry,
} from '../lib/server/timetable'
import { addGuardian, createStudent } from '../lib/server/students'
import {
  addMember,
  admin,
  createSchool,
  createUser,
} from './helpers'

let A: string
let B: string
let dirA: { id: string; client: SupabaseClient }
let secA: { id: string; client: SupabaseClient }
let teacherA: { id: string; client: SupabaseClient }
let parentA: { id: string; client: SupabaseClient }
let studentAccount: { id: string; client: SupabaseClient }
let dirB: { id: string; client: SupabaseClient }
let yearA: string
let yearB: string
let classA: string
let classCollegeA: string
let classB: string
let studentA1: string
let entryDirection: string

beforeAll(async () => {
  A = await createSchool(`Ecole A ${crypto.randomUUID()}`)
  B = await createSchool(`Ecole B ${crypto.randomUUID()}`)

  const dirAUser = await createUser(`dir-a-${crypto.randomUUID()}@test.ma`)
  const secAUser = await createUser(`sec-a-${crypto.randomUUID()}@test.ma`)
  const teacherAUser = await createUser(
    `ens-a-${crypto.randomUUID()}@test.ma`,
  )
  const parentAUser = await createUser(`parent-a-${crypto.randomUUID()}@test.ma`)
  const studentUser = await createUser(`eleve-${crypto.randomUUID()}@test.ma`)
  const dirBUser = await createUser(`dir-b-${crypto.randomUUID()}@test.ma`)
  dirA = dirAUser
  secA = secAUser
  teacherA = teacherAUser
  parentA = parentAUser
  studentAccount = studentUser
  dirB = dirBUser

  await addMember(A, dirA.id, 'direction')
  await addMember(A, secA.id, 'secretariat')
  await addMember(A, teacherA.id, 'enseignant')
  await addMember(B, dirB.id, 'direction')

  const createdA1 = await createStudent(secA.id, A, {
    firstName: 'Lina',
    lastName: 'Benali',
    cycle: 'primaire',
    level: '4AP',
  })
  studentA1 = createdA1.studentId

  const createdCollege = await createStudent(dirA.id, A, {
    firstName: 'Youssef',
    lastName: 'College',
    cycle: 'college',
    level: '1AC',
    email: studentUser.email,
  })

  const yearRows = await Promise.all([
    admin
      .from('academic_years')
      .insert({
        school_id: A,
        label: `2026-2027-${crypto.randomUUID()}`,
        starts_on: '2026-09-01',
        ends_on: '2027-06-30',
        is_current: true,
      })
      .select('id')
      .single(),
    admin
      .from('academic_years')
      .insert({
        school_id: B,
        label: `2026-2027-${crypto.randomUUID()}`,
        starts_on: '2026-09-01',
        ends_on: '2027-06-30',
        is_current: true,
      })
      .select('id')
      .single(),
  ])
  yearA = yearRows[0].data?.id as string
  yearB = yearRows[1].data?.id as string

  async function insertClass(
    schoolId: string,
    academicYearId: string,
    name: string,
    cycle: 'primaire' | 'college',
    level: string,
  ): Promise<string> {
    const { data, error } = await admin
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

  classA = await insertClass(A, yearA, '4AP A', 'primaire', '4AP')
  classCollegeA = await insertClass(A, yearA, '1AC A', 'college', '1AC')
  classB = await insertClass(B, yearB, '4AP A', 'primaire', '4AP')

  for (const [studentId, classId] of [
    [studentA1, classA],
    [createdCollege.studentId, classCollegeA],
  ] as const) {
    const { error } = await admin.from('enrollments').insert({
      school_id: A,
      student_id: studentId,
      class_id: classId,
      academic_year_id: yearA,
    })
    if (error) throw error
  }

  // Parent link: guardian of studentA1 (adds the parent membership too).
  await addGuardian(dirA.id, A, studentA1, {
    firstName: 'Nadia',
    lastName: 'Benali',
    email: parentAUser.email,
    relationship: 'mother',
  })

  await addTimetableEntry(dirA.id, A, {
    classId: classCollegeA,
    academicYearId: yearA,
    dayOfWeek: 1,
    period: 1,
    subject: 'Arabe',
  })
})

test('la direction ajoute une entrée', async () => {
  const result = await addTimetableEntry(dirA.id, A, {
    classId: classA,
    academicYearId: yearA,
    dayOfWeek: 1,
    period: 1,
    subject: 'Mathématiques',
    room: 'S12',
  })
  entryDirection = result.entryId

  const { data, error } = await admin
    .from('timetable_entries')
    .select('subject, room, day_of_week, period')
    .eq('id', result.entryId)
  expect(error).toBeNull()
  expect(data).toEqual([
    {
      subject: 'Mathématiques',
      room: 'S12',
      day_of_week: 1,
      period: 1,
    },
  ])
})

test('le secrétariat ajoute une entrée', async () => {
  const result = await addTimetableEntry(secA.id, A, {
    classId: classA,
    academicYearId: yearA,
    dayOfWeek: 1,
    period: 2,
    subject: 'Français',
  })
  expect(result.entryId).toBeTruthy()
})

test('un enseignant ne peut pas écrire', async () => {
  await expect(
    addTimetableEntry(teacherA.id, A, {
      classId: classA,
      academicYearId: yearA,
      dayOfWeek: 2,
      period: 1,
      subject: 'Histoire',
    }),
  ).rejects.toThrow('forbidden')
})

test('un parent ne peut pas écrire', async () => {
  await expect(
    addTimetableEntry(parentA.id, A, {
      classId: classA,
      academicYearId: yearA,
      dayOfWeek: 2,
      period: 1,
      subject: 'Histoire',
    }),
  ).rejects.toThrow('forbidden')
})

test('un créneau déjà occupé est refusé', async () => {
  await expect(
    addTimetableEntry(dirA.id, A, {
      classId: classA,
      academicYearId: yearA,
      dayOfWeek: 1,
      period: 1,
      subject: 'Physique',
    }),
  ).rejects.toThrow('duplicate')
})

test('jour, période ou matière invalides sont refusés', async () => {
  const base = {
    classId: classA,
    academicYearId: yearA,
    subject: 'Test',
  }
  for (const dayOfWeek of [0, 7]) {
    await expect(
      addTimetableEntry(dirA.id, A, { ...base, dayOfWeek, period: 1 }),
    ).rejects.toThrow('invalid')
  }
  for (const period of [0, 13]) {
    await expect(
      addTimetableEntry(dirA.id, A, { ...base, dayOfWeek: 1, period }),
    ).rejects.toThrow('invalid')
  }
  await expect(
    addTimetableEntry(dirA.id, A, {
      classId: classA,
      academicYearId: yearA,
      dayOfWeek: 1,
      period: 1,
      subject: '   ',
    }),
  ).rejects.toThrow('invalid')
})

test('une classe d’une autre école est refusée', async () => {
  await expect(
    addTimetableEntry(dirA.id, A, {
      classId: classB,
      academicYearId: yearA,
      dayOfWeek: 1,
      period: 1,
      subject: 'Test',
    }),
  ).rejects.toThrow('invalid')
})

test('la direction supprime une entrée', async () => {
  await removeTimetableEntry(dirA.id, A, entryDirection)

  const { data } = await admin
    .from('timetable_entries')
    .select('id')
    .eq('id', entryDirection)
  expect(data ?? []).toEqual([])

  await expect(
    removeTimetableEntry(dirA.id, A, entryDirection),
  ).rejects.toThrow('entry_not_found')
})

test('une entrée d’une autre école est introuvable', async () => {
  const foreign = await addTimetableEntry(dirB.id, B, {
    classId: classB,
    academicYearId: yearB,
    dayOfWeek: 1,
    period: 1,
    subject: 'Test B',
  })

  await expect(
    removeTimetableEntry(dirA.id, A, foreign.entryId),
  ).rejects.toThrow('entry_not_found')
})

test('un parent voit l’emploi du temps de la classe de son enfant', async () => {
  const { data, error } = await parentA.client
    .from('timetable_entries')
    .select('class_id')
    .eq('class_id', classA)
  expect(error).toBeNull()
  expect(data).toHaveLength(1) // Français (Mathématiques a été supprimée).

  const { data: college } = await parentA.client
    .from('timetable_entries')
    .select('class_id')
    .eq('class_id', classCollegeA)
  expect(college ?? []).toEqual([])
})

test('un élève voit l’emploi du temps de sa classe', async () => {
  const { data, error } = await studentAccount.client
    .from('timetable_entries')
    .select('class_id')
    .eq('class_id', classCollegeA)
  expect(error).toBeNull()
  expect(data).toHaveLength(1)

  const { data: primaire } = await studentAccount.client
    .from('timetable_entries')
    .select('class_id')
    .eq('class_id', classA)
  expect(primaire ?? []).toEqual([])
})

test('un enseignant voit les entrées de son école', async () => {
  const { data, error } = await teacherA.client
    .from('timetable_entries')
    .select('school_id')
  expect(error).toBeNull()
  expect(data?.length).toBe(2) // Français (classA) + Arabe (classCollegeA).
  expect(data?.every((row) => row.school_id === A)).toBe(true)
})

test('une autre école ne voit que les siennes', async () => {
  const { data, error } = await dirB.client
    .from('timetable_entries')
    .select('school_id')
  expect(error).toBeNull()
  expect(data?.every((row) => row.school_id === B)).toBe(true)
  expect(data).toHaveLength(1) // Test B.
})