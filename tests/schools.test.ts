import type { SupabaseClient } from '@supabase/supabase-js'
import { beforeAll, expect, test } from 'vitest'
import { direction, listMySchools } from '../lib/schools'
import ar from '../messages/ar.json'
import fr from '../messages/fr.json'
import { addMember, createSchool, createUser } from './helpers'

let orphan: { id: string; email: string; client: SupabaseClient }
let teacherParent: { id: string; email: string; client: SupabaseClient }

beforeAll(async () => {
  orphan = await createUser(`orphan-${crypto.randomUUID()}@test.ma`)
  teacherParent = await createUser(`tp-${crypto.randomUUID()}@test.ma`)

  const schoolId = await createSchool(`Ecole TP ${crypto.randomUUID()}`)
  await addMember(schoolId, teacherParent.id, 'enseignant')
  await addMember(schoolId, teacherParent.id, 'parent')
})

test('aucune école : liste vide', async () => {
  expect(await listMySchools(orphan.client)).toEqual([])
})

test('deux rôles dans une école : une seule entrée', async () => {
  const s = await listMySchools(teacherParent.client)
  expect(s).toHaveLength(1)
  expect(s[0].roles.sort()).toEqual(['enseignant', 'parent'])
})

test('arabe de droite à gauche', () => {
  expect(direction('ar')).toBe('rtl')
})

test('mêmes clés en français et en arabe', () => {
  expect(Object.keys(ar).sort()).toEqual(Object.keys(fr).sort())
})
