import type { SupabaseClient } from '@supabase/supabase-js'
import { beforeAll, expect, test } from 'vitest'
import { addMember, admin, createSchool, createUser } from './helpers'

let root: { id: string; client: SupabaseClient }
let dirA: { id: string; client: SupabaseClient }
let A: string

beforeAll(async () => {
  root = await createUser(`root-${crypto.randomUUID()}@test.ma`)
  const { error } = await admin
    .from('platform_admins')
    .insert({ user_id: root.id })
  if (error) throw error

  A = await createSchool(`Ecole A ${crypto.randomUUID()}`)
  dirA = await createUser(`dir-${crypto.randomUUID()}@test.ma`)
  await addMember(A, dirA.id, 'direction')
})

test('un super-admin crée une école', async () => {
  const { data, error } = await root.client.rpc('create_school', {
    p_name: `Ecole ${crypto.randomUUID()}`,
  })
  expect(error).toBeNull()
  expect(typeof data).toBe('string')
})

test('une école suspendue coupe l’accès immédiatement', async () => {
  await root.client.rpc('set_school_status', {
    p_school: A,
    p_status: 'suspended',
  })
  const { data } = await dirA.client
    .from('memberships')
    .select('id')
    .eq('school_id', A)
  expect(data).toEqual([])
})

test('la direction ne réactive pas son école', async () => {
  const { error } = await dirA.client.rpc('set_school_status', {
    p_school: A,
    p_status: 'active',
  })
  expect(error).not.toBeNull()
})

test('personne ne s’ajoute aux super-admins', async () => {
  const { error } = await dirA.client
    .from('platform_admins')
    .insert({ user_id: dirA.id })
  expect(error).not.toBeNull()
})

test('un non super-admin ne crée pas d’école', async () => {
  const { error } = await dirA.client.rpc('create_school', { p_name: 'x' })
  expect(error).not.toBeNull()
})

test('un super-admin réactive une école suspendue', async () => {
  const { error } = await root.client.rpc('set_school_status', {
    p_school: A,
    p_status: 'active',
  })
  expect(error).toBeNull()
  const { data } = await dirA.client
    .from('memberships')
    .select('id')
    .eq('school_id', A)
  expect(data?.length).toBeGreaterThan(0)
})
