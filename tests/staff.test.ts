import type { SupabaseClient } from '@supabase/supabase-js'
import { beforeAll, expect, test } from 'vitest'
import { removeMember } from '../lib/server/invite'
import { addMember, admin, createSchool, createUser } from './helpers'

type TestUser = { id: string; email: string; client: SupabaseClient }

let A: string
let B: string
let dirA: TestUser
let secA: TestUser
let teacherA: TestUser
let dirB: TestUser
let teacherAMembership: string
let dirAMembership: string
let bMembership: string

async function membershipId(
  schoolId: string,
  userId: string,
): Promise<string> {
  const { data } = await admin
    .from('memberships')
    .select('id')
    .eq('school_id', schoolId)
    .eq('user_id', userId)
    .single()
  if (!data) throw new Error('membership introuvable')
  return data.id as string
}

beforeAll(async () => {
  A = await createSchool(`Ecole A ${crypto.randomUUID()}`)
  B = await createSchool(`Ecole B ${crypto.randomUUID()}`)
  dirA = await createUser(`dir-${crypto.randomUUID()}@test.ma`)
  secA = await createUser(`sec-${crypto.randomUUID()}@test.ma`)
  teacherA = await createUser(`ens-${crypto.randomUUID()}@test.ma`)
  dirB = await createUser(`dir-b-${crypto.randomUUID()}@test.ma`)
  await addMember(A, dirA.id, 'direction')
  await addMember(A, secA.id, 'secretariat')
  await addMember(A, teacherA.id, 'enseignant')
  await addMember(B, dirB.id, 'direction')

  teacherAMembership = await membershipId(A, teacherA.id)
  dirAMembership = await membershipId(A, dirA.id)
  bMembership = await membershipId(B, dirB.id)
})

test('un enseignant ne peut pas révoquer', async () => {
  await expect(
    removeMember(teacherA.id, A, teacherAMembership),
  ).rejects.toThrow('forbidden')
})

test('le secrétariat ne peut pas révoquer', async () => {
  await expect(removeMember(secA.id, A, teacherAMembership)).rejects.toThrow(
    'forbidden',
  )
})

test('le dernier compte direction ne peut pas être révoqué', async () => {
  await expect(removeMember(dirA.id, A, dirAMembership)).rejects.toThrow(
    'last_direction',
  )
})

test("une affiliation d'une autre école est introuvable", async () => {
  await expect(removeMember(dirA.id, A, bMembership)).rejects.toThrow(
    'member_not_found',
  )
})

test('révoquer une affiliation inexistante est signalé', async () => {
  await expect(
    removeMember(dirA.id, A, crypto.randomUUID()),
  ).rejects.toThrow('member_not_found')
})

test('la direction révoque un enseignant', async () => {
  await removeMember(dirA.id, A, teacherAMembership)

  const { data } = await admin
    .from('memberships')
    .select('id')
    .eq('id', teacherAMembership)
  expect(data ?? []).toEqual([])

  // The revoked teacher can no longer list the school's memberships.
  const { data: rows } = await teacherA.client
    .from('memberships')
    .select('id')
    .eq('school_id', A)
  expect(rows ?? []).toEqual([])
})