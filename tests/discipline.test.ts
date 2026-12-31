import type { SupabaseClient } from '@supabase/supabase-js'
import { beforeAll, expect, test } from 'vitest'
import {
  recordDisciplineIncident,
  recordPoints,
  recordSanction,
} from '../lib/server/discipline'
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
let studentA1: string
let studentA2: string
let studentB: string

beforeAll(async () => {
  A = await createSchool(`Ecole A ${crypto.randomUUID()}`)
  B = await createSchool(`Ecole B ${crypto.randomUUID()}`)
  dirA = await createUser(`dir-a-${crypto.randomUUID()}@test.ma`)
  secA = await createUser(`sec-a-${crypto.randomUUID()}@test.ma`)
  teacherA = await createUser(`ens-a-${crypto.randomUUID()}@test.ma`)
  dirB = await createUser(`dir-b-${crypto.randomUUID()}@test.ma`)
  parentA = await createUser(`parent-a-${crypto.randomUUID()}@test.ma`)
  parentOther = await createUser(`parent-o-${crypto.randomUUID()}@test.ma`)

  await addMember(A, dirA.id, 'direction')
  await addMember(A, secA.id, 'secretariat')
  await addMember(A, teacherA.id, 'enseignant')
  await addMember(B, dirB.id, 'direction')

  studentA1 = (
    await createStudent(secA.id, A, {
      firstName: 'Lina',
      lastName: 'A1',
      cycle: 'primaire',
      level: 'CE1',
    })
  ).studentId
  studentA2 = (
    await createStudent(secA.id, A, {
      firstName: 'Adam',
      lastName: 'A2',
      cycle: 'primaire',
      level: 'CE1',
    })
  ).studentId
  studentB = (
    await createStudent(dirB.id, B, {
      firstName: 'Sara',
      lastName: 'B1',
      cycle: 'primaire',
      level: 'CE1',
    })
  ).studentId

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
})

test('la direction enregistre un incident de comportement', async () => {
  const { id } = await recordDisciplineIncident(dirA.id, A, {
    studentId: studentA1,
    academicDate: '2026-10-05',
    category: 'retard',
    severity: 'moyenne',
    description: '20 minutes',
  })
  expect(id).toBeTruthy()

  const { data } = await admin
    .from('discipline_incidents')
    .select('student_id, academic_date, category, severity, description, recorded_by')
    .eq('id', id)
    .maybeSingle()
  expect(data).toMatchObject({
    student_id: studentA1,
    academic_date: '2026-10-05',
    category: 'retard',
    severity: 'moyenne',
    description: '20 minutes',
    recorded_by: dirA.id,
  })
})

test('un enseignant enregistre ; sévérité par défaut « faible »', async () => {
  const { id } = await recordDisciplineIncident(teacherA.id, A, {
    studentId: studentA1,
    academicDate: '2026-10-06',
    category: 'devoir non fait',
  })
  const { data } = await admin
    .from('discipline_incidents')
    .select('severity, recorded_by')
    .eq('id', id)
    .maybeSingle()
  expect(data).toMatchObject({ severity: 'faible', recorded_by: teacherA.id })
})

test('le secrétariat ne peut pas enregistrer', async () => {
  await expect(
    recordDisciplineIncident(secA.id, A, {
      studentId: studentA1,
      academicDate: '2026-10-07',
      category: 'x',
    }),
  ).rejects.toThrow('forbidden')
})

test('un parent ne peut pas enregistrer', async () => {
  await expect(
    recordDisciplineIncident(parentA.id, A, {
      studentId: studentA1,
      academicDate: '2026-10-07',
      category: 'x',
    }),
  ).rejects.toThrow('forbidden')
})

test('catégorie, sévérité ou date invalide refusée', async () => {
  const base = { studentId: studentA1, academicDate: '2026-10-08' }
  await expect(
    recordDisciplineIncident(dirA.id, A, { ...base, category: '  ' }),
  ).rejects.toThrow('invalid')
  await expect(
    recordDisciplineIncident(dirA.id, A, {
      ...base,
      category: 'x',
      severity: 'capitale',
    }),
  ).rejects.toThrow('invalid')
  await expect(
    recordDisciplineIncident(dirA.id, A, {
      studentId: studentA1,
      academicDate: '08/10/2026',
      category: 'x',
    }),
  ).rejects.toThrow('invalid')
})

test("un élève d'une autre école est refusé", async () => {
  await expect(
    recordDisciplineIncident(dirA.id, A, {
      studentId: studentB,
      academicDate: '2026-10-08',
      category: 'x',
    }),
  ).rejects.toThrow('student_not_found')
})

test('un parent ne voit que les incidents de son enfant', async () => {
  await recordDisciplineIncident(teacherA.id, A, {
    studentId: studentA1,
    academicDate: '2026-10-09',
    category: 'bavardage',
  })
  await recordDisciplineIncident(teacherA.id, A, {
    studentId: studentA2,
    academicDate: '2026-10-09',
    category: 'bavardage',
  })

  const { data: pA, error: eA } = await parentA.client
    .from('discipline_incidents')
    .select('student_id')
  expect(eA).toBeNull()
  expect(pA?.length).toBeGreaterThan(0)
  expect(pA?.every((row) => row.student_id === studentA1)).toBe(true)

  const { data: pO } = await parentOther.client
    .from('discipline_incidents')
    .select('student_id')
  expect(pO?.every((row) => row.student_id === studentA2)).toBe(true)
})

test("une école ne voit pas les incidents d'une autre", async () => {
  const { data, error } = await dirB.client
    .from('discipline_incidents')
    .select('school_id')
  expect(error).toBeNull()
  expect(data ?? []).toEqual([])
})

// --- Lot 21 : sanctions & points de comportement ---

test('la direction enregistre une sanction liée à un incident', async () => {
  const { id: incidentId } = await recordDisciplineIncident(
    teacherA.id,
    A,
    {
      studentId: studentA1,
      academicDate: '2026-10-12',
      category: 'insolence',
      severity: 'grave',
    },
  )
  const { id } = await recordSanction(dirA.id, A, {
    studentId: studentA1,
    incidentId,
    academicDate: '2026-10-12',
    kind: 'retenue',
    description: '2 heures samedi',
  })
  expect(id).toBeTruthy()

  const { data } = await admin
    .from('discipline_sanctions')
    .select('student_id, incident_id, academic_date, kind, description, recorded_by')
    .eq('id', id)
    .maybeSingle()
  expect(data).toMatchObject({
    student_id: studentA1,
    incident_id: incidentId,
    academic_date: '2026-10-12',
    kind: 'retenue',
    description: '2 heures samedi',
    recorded_by: dirA.id,
  })
})

test('un enseignant enregistre une sanction autonome', async () => {
  const { id } = await recordSanction(teacherA.id, A, {
    studentId: studentA2,
    academicDate: '2026-10-13',
    kind: 'avertissement',
  })
  const { data } = await admin
    .from('discipline_sanctions')
    .select('incident_id, recorded_by')
    .eq('id', id)
    .maybeSingle()
  expect(data).toMatchObject({ incident_id: null, recorded_by: teacherA.id })
})

test("une sanction ne peut pas viser l'incident d'un autre élève ou d'une autre école", async () => {
  const { id: otherStudentIncident } = await recordDisciplineIncident(
    teacherA.id,
    A,
    {
      studentId: studentA2,
      academicDate: '2026-10-14',
      category: 'retard',
    },
  )
  await expect(
    recordSanction(dirA.id, A, {
      studentId: studentA1,
      incidentId: otherStudentIncident,
      academicDate: '2026-10-14',
      kind: 'retenue',
    }),
  ).rejects.toThrow('incident_not_found')

  const { id: schoolBIncident } = await recordDisciplineIncident(
    dirB.id,
    B,
    {
      studentId: studentB,
      academicDate: '2026-10-14',
      category: 'retard',
    },
  )
  await expect(
    recordSanction(dirA.id, A, {
      studentId: studentA1,
      incidentId: schoolBIncident,
      academicDate: '2026-10-14',
      kind: 'retenue',
    }),
  ).rejects.toThrow('incident_not_found')
})

test('secrétariat et parent ne peuvent pas enregistrer de sanction', async () => {
  await expect(
    recordSanction(secA.id, A, {
      studentId: studentA1,
      academicDate: '2026-10-15',
      kind: 'retenue',
    }),
  ).rejects.toThrow('forbidden')
  await expect(
    recordSanction(parentA.id, A, {
      studentId: studentA1,
      academicDate: '2026-10-15',
      kind: 'retenue',
    }),
  ).rejects.toThrow('forbidden')
  await expect(
    recordSanction(dirA.id, A, {
      studentId: studentA1,
      academicDate: '2026-10-15',
      kind: '  ',
    }),
  ).rejects.toThrow('invalid')
})

test("le parent voit les sanctions de son enfant uniquement", async () => {
  await recordSanction(teacherA.id, A, {
    studentId: studentA1,
    academicDate: '2026-10-16',
    kind: 'excuse écrite',
  })
  await recordSanction(teacherA.id, A, {
    studentId: studentA2,
    academicDate: '2026-10-16',
    kind: 'excuse écrite',
  })

  const { data: pA, error: eA } = await parentA.client
    .from('discipline_sanctions')
    .select('student_id')
  expect(eA).toBeNull()
  expect(pA?.length).toBeGreaterThan(0)
  expect(pA?.every((row) => row.student_id === studentA1)).toBe(true)

  const { data: dirBData, error: eB } = await dirB.client
    .from('discipline_sanctions')
    .select('school_id')
  expect(eB).toBeNull()
  expect(dirBData ?? []).toEqual([])
})

test('un enseignant enregistre des points ; le total est la somme des deltas', async () => {
  const { id: debit } = await recordPoints(teacherA.id, A, {
    studentId: studentA1,
    academicDate: '2026-10-17',
    delta: -5,
    reason: 'bavardage en classe',
  })
  await recordPoints(dirA.id, A, {
    studentId: studentA1,
    academicDate: '2026-10-18',
    delta: '3',
    reason: 'participation',
  })
  const { data: row } = await admin
    .from('discipline_points')
    .select('delta, reason, recorded_by')
    .eq('id', debit)
    .maybeSingle()
  expect(row).toMatchObject({
    delta: -5,
    reason: 'bavardage en classe',
    recorded_by: teacherA.id,
  })

  const { data: all } = await admin
    .from('discipline_points')
    .select('delta')
    .eq('school_id', A)
    .eq('student_id', studentA1)
  const total = ((all ?? []) as { delta: number }[]).reduce(
    (sum, item) => sum + item.delta,
    0,
  )
  expect(total).toBe(-2)

  const { data: pA, error: eA } = await parentA.client
    .from('discipline_points')
    .select('student_id')
  expect(eA).toBeNull()
  expect(pA?.length).toBeGreaterThan(0)
  expect(pA?.every((item) => item.student_id === studentA1)).toBe(true)
})

test('points : delta hors bornes, nul, non entier ou motif vide refusés', async () => {
  const base = {
    studentId: studentA1,
    academicDate: '2026-10-19',
    reason: 'test',
  }
  for (const delta of [0, 21, -21, 1.5, 'abc', '']) {
    await expect(
      recordPoints(dirA.id, A, { ...base, delta }),
    ).rejects.toThrow('invalid')
  }
  await expect(
    recordPoints(dirA.id, A, { ...base, delta: 2, reason: '  ' }),
  ).rejects.toThrow('invalid')
  await expect(
    recordPoints(dirA.id, A, {
      ...base,
      studentId: studentB,
      delta: 2,
    }),
  ).rejects.toThrow('student_not_found')
  await expect(
    recordPoints(secA.id, A, { ...base, delta: 2 }),
  ).rejects.toThrow('forbidden')
})

test("une école ne voit ni sanctions ni points d'une autre", async () => {
  const { data: sanctions, error: eS } = await dirB.client
    .from('discipline_sanctions')
    .select('school_id')
  expect(eS).toBeNull()
  expect(sanctions ?? []).toEqual([])

  const { data: points, error: eP } = await dirB.client
    .from('discipline_points')
    .select('school_id')
  expect(eP).toBeNull()
  expect(points ?? []).toEqual([])
})