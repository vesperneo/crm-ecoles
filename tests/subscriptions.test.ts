import type { SupabaseClient } from '@supabase/supabase-js'
import { beforeAll, expect, test } from 'vitest'
import {
  addMember,
  admin,
  anon,
  createSchool,
  createUser,
} from './helpers'

let root: { id: string; client: SupabaseClient }
let dirA: { id: string; client: SupabaseClient }
let dirB: { id: string; client: SupabaseClient }
let A: string
let B: string

beforeAll(async () => {
  root = await createUser(`root-${crypto.randomUUID()}@test.ma`)
  const { error } = await admin
    .from('platform_admins')
    .insert({ user_id: root.id })
  if (error) throw error

  A = await createSchool(`Ecole A ${crypto.randomUUID()}`)
  B = await createSchool(`Ecole B ${crypto.randomUUID()}`)

  dirA = await createUser(`dir-a-${crypto.randomUUID()}@test.ma`)
  dirB = await createUser(`dir-b-${crypto.randomUUID()}@test.ma`)
  await addMember(A, dirA.id, 'direction')
  await addMember(B, dirB.id, 'direction')
})

test('le super-admin définit l’abonnement d’une école', async () => {
  const { error } = await root.client.rpc('set_subscription', {
    p_school: A,
    p_plan: 'Standard',
    p_starts_on: '2026-09-01',
    p_ends_on: '2027-06-30',
    p_amount: '12000.00',
    p_notes: 'Forfait annuel',
  })
  expect(error).toBeNull()

  const { data, error: selectError } = await admin
    .from('subscriptions')
    .select('plan, starts_on, ends_on, amount, notes')
    .eq('school_id', A)
  expect(selectError).toBeNull()
  expect(data).toEqual([
    {
      plan: 'Standard',
      starts_on: '2026-09-01',
      ends_on: '2027-06-30',
      amount: 12000,
      notes: 'Forfait annuel',
    },
  ])
})

test('définir deux fois remplace l’abonnement', async () => {
  const { error } = await root.client.rpc('set_subscription', {
    p_school: A,
    p_plan: 'Premium',
    p_starts_on: '2027-09-01',
    p_ends_on: '2028-06-30',
    p_amount: '18000.00',
    p_notes: null,
  })
  expect(error).toBeNull()

  const { data, error: selectError } = await admin
    .from('subscriptions')
    .select('plan, amount, notes')
    .eq('school_id', A)
  expect(selectError).toBeNull()
  expect(data).toEqual([
    { plan: 'Premium', amount: 18000, notes: null },
  ])
})

test('un abonnement invalide est refusé', async () => {
  const base = {
    p_school: B,
    p_starts_on: '2026-09-01',
    p_ends_on: '2027-06-30',
    p_amount: '100.00',
    p_notes: null,
  }

  const emptyPlan = await root.client.rpc('set_subscription', {
    ...base,
    p_plan: '   ',
  })
  expect(emptyPlan.error?.message).toContain('invalid_subscription')

  const badDates = await root.client.rpc('set_subscription', {
    ...base,
    p_plan: 'Standard',
    p_starts_on: '2027-09-01',
    p_ends_on: '2026-06-30',
  })
  expect(badDates.error?.message).toContain('invalid_subscription')

  const badAmount = await root.client.rpc('set_subscription', {
    ...base,
    p_plan: 'Standard',
    p_amount: '0',
  })
  expect(badAmount.error?.message).toContain('invalid_subscription')

  const unknownSchool = await root.client.rpc('set_subscription', {
    ...base,
    p_school: '00000000-0000-4000-8000-000000000000',
    p_plan: 'Standard',
  })
  expect(unknownSchool.error?.message).toContain('school_not_found')
})

test('la direction ne gère pas les abonnements', async () => {
  const forbidden = await dirA.client.rpc('set_subscription', {
    p_school: A,
    p_plan: 'Piraté',
    p_starts_on: '2026-09-01',
    p_ends_on: '2027-06-30',
    p_amount: '1.00',
    p_notes: null,
  })
  expect(forbidden.error?.message).toContain('forbidden')

  const { data } = await dirA.client
    .from('subscriptions')
    .select('school_id')
  expect(data ?? []).toEqual([])

  const { error: insertError } = await dirA.client
    .from('subscriptions')
    .insert({ school_id: A, plan: 'Piraté' })
  expect(insertError).not.toBeNull()
})

test('le super-admin voit toutes les écoles', async () => {
  const { data, error } = await root.client
    .from('schools')
    .select('id')
  expect(error).toBeNull()
  expect(data?.some((row) => row.id === A)).toBe(true)
  expect(data?.some((row) => row.id === B)).toBe(true)

  const { data: schoolA } = await dirA.client
    .from('schools')
    .select('id')
  expect(schoolA).toEqual([{ id: A }])

  const { data: schoolB } = await dirB.client
    .from('schools')
    .select('id')
  expect(schoolB).toEqual([{ id: B }])
})

test('un anonyme ne voit rien', async () => {
  const { data: subscriptions } = await anon.from('subscriptions').select(
    'school_id',
  )
  expect(subscriptions ?? []).toEqual([])

  const { data: schools } = await anon.from('schools').select('id')
  expect(schools ?? []).toEqual([])
})