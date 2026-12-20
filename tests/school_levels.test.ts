import type { SupabaseClient } from '@supabase/supabase-js'
import { beforeAll, expect, test } from 'vitest'
import { addMember, createSchool, createUser } from './helpers'

let A: string
let B: string
let dirA: { id: string; client: SupabaseClient }
let secA: { id: string; client: SupabaseClient }
let teacherA: { id: string; client: SupabaseClient }
let dirB: { id: string; client: SupabaseClient }

beforeAll(async () => {
  A = await createSchool(`Ecole A ${crypto.randomUUID()}`)
  B = await createSchool(`Ecole B ${crypto.randomUUID()}`)
  dirA = await createUser(`dir-a-${crypto.randomUUID()}@test.ma`)
  secA = await createUser(`sec-a-${crypto.randomUUID()}@test.ma`)
  teacherA = await createUser(`ens-a-${crypto.randomUUID()}@test.ma`)
  dirB = await createUser(`dir-b-${crypto.randomUUID()}@test.ma`)
  await addMember(A, dirA.id, 'direction')
  await addMember(A, secA.id, 'secretariat')
  await addMember(A, teacherA.id, 'enseignant')
  await addMember(B, dirB.id, 'direction')
})

test('la direction ajoute un niveau', async () => {
  const { data, error } = await dirA.client
    .from('school_levels')
    .insert({ school_id: A, cycle: 'primaire', label: 'CP', position: 1 })
    .select('id, label, cycle')
    .single()
  expect(error).toBeNull()
  expect(data?.label).toBe('CP')
  expect(data?.cycle).toBe('primaire')
})

test('le cycle maternelle est disponible', async () => {
  const { data, error } = await dirA.client
    .from('school_levels')
    .insert({ school_id: A, cycle: 'maternelle', label: 'TPS', position: 1 })
    .select('id, cycle')
    .single()
  expect(error).toBeNull()
  expect(data?.cycle).toBe('maternelle')
})

test('le secrétariat ajoute un niveau', async () => {
  const { error } = await secA.client
    .from('school_levels')
    .insert({ school_id: A, cycle: 'college', label: '1AC', position: 1 })
  expect(error).toBeNull()
})

test('un enseignant ne peut pas écrire un niveau', async () => {
  const { error } = await teacherA.client
    .from('school_levels')
    .insert({ school_id: A, cycle: 'primaire', label: 'CE1', position: 2 })
  expect(error).not.toBeNull()
})

test('un doublon (école, cycle, libellé) est refusé', async () => {
  const { error } = await dirA.client
    .from('school_levels')
    .insert({ school_id: A, cycle: 'primaire', label: 'CP', position: 3 })
  expect(error).not.toBeNull()
})

test('un membre lit les niveaux de son école', async () => {
  const { data, error } = await teacherA.client
    .from('school_levels')
    .select('school_id')
  expect(error).toBeNull()
  expect(data?.length).toBeGreaterThanOrEqual(2)
  expect(data?.every((row) => row.school_id === A)).toBe(true)
})

test('isolement entre écoles', async () => {
  const { error } = await dirB.client
    .from('school_levels')
    .insert({ school_id: B, cycle: 'primaire', label: 'CP', position: 1 })
  expect(error).toBeNull()

  const { data: bRows } = await dirB.client
    .from('school_levels')
    .select('school_id')
  expect(bRows).toHaveLength(1)
  expect(bRows?.[0].school_id).toBe(B)

  const { data: aRows } = await dirA.client
    .from('school_levels')
    .select('school_id')
  expect(aRows?.every((row) => row.school_id === A)).toBe(true)
})