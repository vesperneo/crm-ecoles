import type { SupabaseClient } from '@supabase/supabase-js'
import { beforeAll, expect, test } from 'vitest'
import { addMember, anon, createSchool, createUser } from './helpers'

let A: string
let B: string
let dirA: { id: string; client: SupabaseClient }

beforeAll(async () => {
  A = await createSchool(`Ecole A ${crypto.randomUUID()}`)
  B = await createSchool(`Ecole B ${crypto.randomUUID()}`)
  dirA = await createUser(`dir-${crypto.randomUUID()}@test.ma`)
  await addMember(A, dirA.id, 'direction')
})

test('la direction de A ne voit que A', async () => {
  const { data } = await dirA.client.from('schools').select('id')
  expect(data).toEqual([{ id: A }])
})

test('la direction de A ne modifie pas B', async () => {
  const { data } = await dirA.client
    .from('schools')
    .update({ name: 'x' })
    .eq('id', B)
    .select()
  expect(data).toEqual([])
})

test('la direction de A ne s’ajoute pas à B', async () => {
  const { error } = await dirA.client
    .from('memberships')
    .insert({ school_id: B, user_id: dirA.id, role: 'direction' })
  expect(error).not.toBeNull()
})

test('un anonyme ne voit rien', async () => {
  const { data } = await anon.from('schools').select('id')
  expect(data ?? []).toEqual([])
})
