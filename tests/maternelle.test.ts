import type { SupabaseClient } from '@supabase/supabase-js'
import { beforeAll, expect, test } from 'vitest'
import { getMaternelleBulletinSummary } from '../lib/server/bulletins'
import { addGuardian, createStudent } from '../lib/server/students'
import { addMember, admin, createSchool, createUser } from './helpers'

type TestUser = { id: string; email: string; client: SupabaseClient }

let A: string
let yearA: string
let dirA: TestUser
let secA: TestUser
let teacherA: TestUser
let parentA: TestUser
let maternelleStudent: string
let primaireStudent: string
let comp1: string
let comp2: string

beforeAll(async () => {
  A = await createSchool(`Ecole A ${crypto.randomUUID()}`)
  dirA = await createUser(`dir-${crypto.randomUUID()}@test.ma`)
  secA = await createUser(`sec-${crypto.randomUUID()}@test.ma`)
  teacherA = await createUser(`ens-${crypto.randomUUID()}@test.ma`)
  parentA = await createUser(`parent-${crypto.randomUUID()}@test.ma`)
  await addMember(A, dirA.id, 'direction')
  await addMember(A, secA.id, 'secretariat')
  await addMember(A, teacherA.id, 'enseignant')

  const { data: year } = await admin
    .from('academic_years')
    .insert({
      school_id: A,
      label: `2026-${crypto.randomUUID()}`,
      is_current: true,
    })
    .select('id')
    .single()
  yearA = year?.id as string

  maternelleStudent = (
    await createStudent(dirA.id, A, {
      firstName: 'Inès',
      lastName: 'Maternelle',
      cycle: 'maternelle',
      level: 'GS',
    })
  ).studentId
  primaireStudent = (
    await createStudent(dirA.id, A, {
      firstName: 'Adam',
      lastName: 'Primaire',
      cycle: 'primaire',
      level: 'CP',
    })
  ).studentId

  await addGuardian(dirA.id, A, maternelleStudent, {
    firstName: 'Sara',
    lastName: 'Maternelle',
    email: parentA.email,
    relationship: 'mother',
  })

  const { data: comp } = await admin
    .from('maternelle_competencies')
    .insert({
      school_id: A,
      domain: 'Langage oral',
      label: 'Comprendre une consigne',
      position: 1,
    })
    .select('id')
    .single()
  comp1 = comp?.id as string

  const { data: compB } = await admin
    .from('maternelle_competencies')
    .insert({
      school_id: A,
      domain: 'Nombre',
      label: 'Compter les objets',
      position: 1,
    })
    .select('id')
    .single()
  comp2 = compB?.id as string
})

test('la direction ajoute une compétence', async () => {
  const { error } = await dirA.client.from('maternelle_competencies').insert({
    school_id: A,
    domain: 'Nombre',
    label: 'Compter',
    position: 1,
  })
  expect(error).toBeNull()
})

test('un enseignant ne peut pas écrire le catalogue', async () => {
  const { error } = await teacherA.client
    .from('maternelle_competencies')
    .insert({ school_id: A, domain: 'X', label: 'Y', position: 1 })
  expect(error).not.toBeNull()
})

test('un enseignant évalue un élève maternelle', async () => {
  const { error } = await teacherA.client.from('maternelle_assessments').insert({
    school_id: A,
    student_id: maternelleStudent,
    academic_year_id: yearA,
    term: 1,
    competency_id: comp1,
    level: 'a',
    noted_by: teacherA.id,
  })
  expect(error).toBeNull()
})

test('le secrétariat ne peut pas évaluer', async () => {
  const { error } = await secA.client.from('maternelle_assessments').insert({
    school_id: A,
    student_id: maternelleStudent,
    academic_year_id: yearA,
    term: 1,
    competency_id: comp1,
    level: 'eca',
  })
  expect(error).not.toBeNull()
})

test('un élève primaire ne peut pas être évalué en compétences', async () => {
  const { error } = await dirA.client.from('maternelle_assessments').insert({
    school_id: A,
    student_id: primaireStudent,
    academic_year_id: yearA,
    term: 1,
    competency_id: comp1,
    level: 'a',
  })
  expect(error).not.toBeNull()
  expect(error?.message).toContain('not_maternelle')
})

test('un niveau invalide est refusé', async () => {
  const { error } = await dirA.client.from('maternelle_assessments').insert({
    school_id: A,
    student_id: maternelleStudent,
    academic_year_id: yearA,
    term: 2,
    competency_id: comp1,
    level: 'xyz',
  })
  expect(error).not.toBeNull()
})

test('un parent lit les évaluations de son enfant', async () => {
  const { data, error } = await parentA.client
    .from('maternelle_assessments')
    .select('student_id, level')
  expect(error).toBeNull()
  expect(data?.length).toBeGreaterThanOrEqual(1)
  expect(data?.every((row) => row.student_id === maternelleStudent)).toBe(true)
})

// --- Lot 11d : résumé maternelle du bulletin (compétences, pas de notes) ---

test('le résumé maternelle agrège le catalogue actif et les niveaux', async () => {
  const { error } = await dirA.client.from('maternelle_assessments').insert({
    school_id: A,
    student_id: maternelleStudent,
    academic_year_id: yearA,
    term: 1,
    competency_id: comp2,
    level: 'eca',
  })
  expect(error).toBeNull()

  const summary = await getMaternelleBulletinSummary(
    dirA.id,
    A,
    maternelleStudent,
    yearA,
    1,
  )

  expect(summary.competencies.length).toBeGreaterThanOrEqual(2)
  const levels = new Map(
    summary.competencies.map((row) => [row.label, row.level]),
  )
  expect(levels.get('Comprendre une consigne')).toBe('a')
  expect(levels.get('Compter les objets')).toBe('eca')
  // Compétence du catalogue jamais évaluée → niveau null (« non évalué »).
  expect(levels.get('Compter')).toBeNull()
  expect(summary.assessedCount).toBe(2)
  expect(summary.totalCount).toBe(summary.competencies.length)
  expect(summary.absences).toEqual({ total: 0, justified: 0 })
  // Groupé par domaine : le domaine est toujours renseigné.
  expect(summary.competencies.every((row) => row.domain !== '')).toBe(true)
})

test('le résumé maternelle refuse un élève primaire', async () => {
  await expect(
    getMaternelleBulletinSummary(dirA.id, A, primaireStudent, yearA, 1),
  ).rejects.toThrow('not_maternelle')
})

test("le résumé maternelle refuse un élève hors de l'école", async () => {
  const B = await createSchool(`Ecole B ${crypto.randomUUID()}`)
  await addMember(B, dirA.id, 'direction')
  await expect(
    getMaternelleBulletinSummary(dirA.id, B, maternelleStudent, yearA, 1),
  ).rejects.toThrow('student_not_found')
})

test('le secrétariat peut lire le résumé maternelle', async () => {
  const summary = await getMaternelleBulletinSummary(
    secA.id,
    A,
    maternelleStudent,
    yearA,
    1,
  )
  expect(summary.competencies.length).toBeGreaterThanOrEqual(2)
})

test('un parent ne peut pas appeler le résumé serveur', async () => {
  await expect(
    getMaternelleBulletinSummary(parentA.id, A, maternelleStudent, yearA, 1),
  ).rejects.toThrow('forbidden')
})