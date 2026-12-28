import type { SupabaseClient } from '@supabase/supabase-js'
import { beforeAll, expect, test } from 'vitest'
import {
  assignSchoolRole,
  revokeSchoolRole,
} from '../lib/server/platform'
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

// --- Lot 15 : nommer le personnel d'une école (admin plateforme) ---

test("l'admin plateforme affecte un direction à une école", async () => {
  const B = await createSchool(`Ecole B ${crypto.randomUUID()}`)
  const newDir = await createUser(`newdir-${crypto.randomUUID()}@test.ma`)

  const { userId } = await assignSchoolRole(
    root.client,
    B,
    newDir.email,
    'direction',
  )
  expect(userId).toBe(newDir.id)

  const { data } = await admin
    .from('memberships')
    .select('role')
    .eq('school_id', B)
    .eq('user_id', newDir.id)
  expect(data?.length).toBe(1)
  expect(data?.[0].role).toBe('direction')
})

test('le direction nouvellement affecté accède à son école', async () => {
  const B = await createSchool(`Ecole B ${crypto.randomUUID()}`)
  const newDir = await createUser(`newdir-${crypto.randomUUID()}@test.ma`)
  await assignSchoolRole(root.client, B, newDir.email, 'direction')

  // RLS : un direction lit les memberships de son école (débloque l'onboarding).
  const { data, error } = await newDir.client
    .from('memberships')
    .select('id')
    .eq('school_id', B)
  expect(error).toBeNull()
  expect(data?.length).toBeGreaterThan(0)
})

test('un non admin plateforme ne peut pas affecter un rôle', async () => {
  const B = await createSchool(`Ecole B ${crypto.randomUUID()}`)
  const target = await createUser(`target-${crypto.randomUUID()}@test.ma`)
  await expect(
    assignSchoolRole(dirA.client, B, target.email, 'direction'),
  ).rejects.toThrow('forbidden')
})

test('email ou rôle non staff refusés', async () => {
  const B = await createSchool(`Ecole B ${crypto.randomUUID()}`)
  const target = await createUser(`target-${crypto.randomUUID()}@test.ma`)
  await expect(
    assignSchoolRole(root.client, B, 'pas-un-email', 'direction'),
  ).rejects.toThrow('invalid')
  await expect(
    assignSchoolRole(root.client, B, target.email, 'parent'),
  ).rejects.toThrow('invalid')
})

test('ré-affecter un rôle existant est un no-op', async () => {
  const B = await createSchool(`Ecole B ${crypto.randomUUID()}`)
  const target = await createUser(`target-${crypto.randomUUID()}@test.ma`)
  await assignSchoolRole(root.client, B, target.email, 'direction')
  await expect(
    assignSchoolRole(root.client, B, target.email, 'direction'),
  ).resolves.not.toThrow()

  const { data } = await admin
    .from('memberships')
    .select('id')
    .eq('school_id', B)
    .eq('user_id', target.id)
    .eq('role', 'direction')
  expect(data?.length).toBe(1)
})

// --- Lot 16 : l'éditeur révoque le personnel d'une école ---

test("l'admin plateforme révoque un membre du personnel", async () => {
  const B = await createSchool(`Ecole B ${crypto.randomUUID()}`)
  const target = await createUser(`target-${crypto.randomUUID()}@test.ma`)
  await assignSchoolRole(root.client, B, target.email, 'secretariat')

  const { data: mem } = await admin
    .from('memberships')
    .select('id')
    .eq('school_id', B)
    .eq('user_id', target.id)
    .eq('role', 'secretariat')
    .maybeSingle()
  expect(mem).not.toBeNull()

  await revokeSchoolRole(root.client, B, mem!.id as string)

  const { data: after } = await admin
    .from('memberships')
    .select('id')
    .eq('school_id', B)
    .eq('user_id', target.id)
  expect(after?.length ?? 0).toBe(0)
})

test('le dernier direction ne peut pas être révoqué', async () => {
  const B = await createSchool(`Ecole B ${crypto.randomUUID()}`)
  const dir = await createUser(`dir-${crypto.randomUUID()}@test.ma`)
  await assignSchoolRole(root.client, B, dir.email, 'direction')

  const { data: mem } = await admin
    .from('memberships')
    .select('id')
    .eq('school_id', B)
    .eq('role', 'direction')
    .maybeSingle()
  expect(mem).not.toBeNull()

  await expect(
    revokeSchoolRole(root.client, B, mem!.id as string),
  ).rejects.toThrow('last_direction')
})

test('un non admin plateforme ne peut pas révoquer', async () => {
  const B = await createSchool(`Ecole B ${crypto.randomUUID()}`)
  const target = await createUser(`target-${crypto.randomUUID()}@test.ma`)
  await assignSchoolRole(root.client, B, target.email, 'secretariat')

  const { data: mem } = await admin
    .from('memberships')
    .select('id')
    .eq('school_id', B)
    .eq('user_id', target.id)
    .maybeSingle()
  expect(mem).not.toBeNull()

  // dirA est direction de l'école A, pas admin plateforme.
  await expect(
    revokeSchoolRole(dirA.client, B, mem!.id as string),
  ).rejects.toThrow('forbidden')
})
