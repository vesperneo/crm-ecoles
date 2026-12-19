import type { SupabaseClient } from '@supabase/supabase-js'
import { beforeAll, expect, test } from 'vitest'
import { inviteMember } from '../lib/server/invite'
import { addMember, createSchool, createUser } from './helpers'

type TestUser = { id: string; email: string; client: SupabaseClient }

let A: string
let B: string
let dirA: TestUser
let teacherA: TestUser
let teacherB: TestUser

beforeAll(async () => {
  A = await createSchool(`Ecole A ${crypto.randomUUID()}`)
  B = await createSchool(`Ecole B ${crypto.randomUUID()}`)
  dirA = await createUser(`dir-${crypto.randomUUID()}@test.ma`)
  teacherA = await createUser(`ens-a-${crypto.randomUUID()}@test.ma`)
  teacherB = await createUser(`ens-b-${crypto.randomUUID()}@test.ma`)
  await addMember(A, dirA.id, 'direction')
  await addMember(A, teacherA.id, 'enseignant')
  await addMember(B, teacherB.id, 'enseignant')
})

test('un e-mail existant reçoit un second rattachement', async () => {
  const r = await inviteMember(dirA.id, A, teacherB.email, 'enseignant')
  expect(r.userId).toBe(teacherB.id)
  const { data } = await teacherB.client
    .from('memberships')
    .select('role')
    .eq('school_id', A)
  expect(data).toEqual([{ role: 'enseignant' }])
})

test('un enseignant ne peut pas inviter', async () => {
  await expect(
    inviteMember(teacherA.id, A, 'n@test.ma', 'parent'),
  ).rejects.toThrow('forbidden')
})

test('le dernier compte direction ne peut pas être supprimé', async () => {
  const { error } = await dirA.client
    .from('memberships')
    .delete()
    .eq('school_id', A)
    .eq('user_id', dirA.id)
  expect(error).not.toBeNull()
})

test('le journal est en lecture seule', async () => {
  const { data } = await dirA.client
    .from('audit_log')
    .delete()
    .eq('school_id', A)
    .select()
  expect(data ?? []).toEqual([])
})

test('la direction lit le journal', async () => {
  const { data, error } = await dirA.client
    .from('audit_log')
    .select('action')
    .eq('school_id', A)
  expect(error).toBeNull()
  expect(data?.length).toBeGreaterThan(0)
})
