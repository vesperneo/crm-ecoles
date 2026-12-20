import type { SupabaseClient } from '@supabase/supabase-js'
import { beforeAll, expect, test } from 'vitest'
import { createInvoice } from '../lib/server/invoices'
import { recordPayment, voidPayment } from '../lib/server/payments'
import { createStudent } from '../lib/server/students'
import {
  addMember,
  admin,
  createSchool,
  createUser,
} from './helpers'

let A: string
let dirA: { id: string; client: SupabaseClient }
let secA: { id: string; client: SupabaseClient }
let comptA: { id: string; client: SupabaseClient }
let studentA1: string
let invoice1: string
let invoice2: string
let payment1: string
let payment2: string
let payment3: string

beforeAll(async () => {
  A = await createSchool(`Ecole A ${crypto.randomUUID()}`)

  const dirAUser = await createUser(`dir-a-${crypto.randomUUID()}@test.ma`)
  const secAUser = await createUser(`sec-a-${crypto.randomUUID()}@test.ma`)
  const comptAUser = await createUser(`comp-a-${crypto.randomUUID()}@test.ma`)
  dirA = dirAUser
  secA = secAUser
  comptA = comptAUser

  await addMember(A, dirA.id, 'direction')
  await addMember(A, secA.id, 'secretariat')
  await addMember(A, comptA.id, 'comptable')

  const createdA1 = await createStudent(secA.id, A, {
    firstName: 'Lina',
    lastName: 'Benali',
    cycle: 'primaire',
    level: '4AP',
  })
  studentA1 = createdA1.studentId

  invoice1 = (
    await createInvoice(comptA.id, A, {
      studentId: studentA1,
      label: 'Mensualités',
      amount: '1000.00',
    })
  ).invoiceId
  invoice2 = (
    await createInvoice(comptA.id, A, {
      studentId: studentA1,
      label: 'Frais de dossier',
      amount: '300.00',
    })
  ).invoiceId

  payment1 = (
    await recordPayment(comptA.id, A, {
      invoiceId: invoice1,
      amount: '500.00',
      method: 'cash',
      paidOn: '2026-10-01',
    })
  ).paymentId
  payment2 = (
    await recordPayment(comptA.id, A, {
      invoiceId: invoice1,
      amount: '500.00',
      method: 'check',
      paidOn: '2026-10-02',
    })
  ).paymentId
  payment3 = (
    await recordPayment(dirA.id, A, {
      invoiceId: invoice2,
      amount: '300.00',
      method: 'transfer',
      paidOn: '2026-10-03',
    })
  ).paymentId
})

async function invoiceStatus(invoiceId: string): Promise<string | null> {
  const { data } = await admin
    .from('invoices')
    .select('status')
    .eq('id', invoiceId)
    .single()
  return (data?.status as string) ?? null
}

test('la direction annule un paiement, le statut est recalculé et journalisé', async () => {
  await voidPayment(dirA.id, A, payment1, 'Encaissement enregistré en double')

  const { data: payment } = await admin
    .from('payments')
    .select('voided_at, voided_by, void_reason')
    .eq('id', payment1)
    .single()
  expect(payment?.voided_at).not.toBeNull()
  expect(payment?.voided_by).toBe(dirA.id)
  expect(payment?.void_reason).toBe('Encaissement enregistré en double')

  // 500 sur 1000 restent payés → partiel.
  expect(await invoiceStatus(invoice1)).toBe('partial')

  const { data: audit } = await dirA.client
    .from('audit_log')
    .select('action, actor_id, target_id')
    .eq('action', 'payment.voided')
  expect(audit).toEqual([
    {
      action: 'payment.voided',
      actor_id: dirA.id,
      target_id: payment1,
    },
  ])
})

test('le comptable annule un paiement soldé', async () => {
  await voidPayment(comptA.id, A, payment3, 'Mauvais compte')

  expect(await invoiceStatus(invoice2)).toBe('unpaid')
})

test('un motif vide est refusé', async () => {
  await expect(
    voidPayment(dirA.id, A, payment2, '   '),
  ).rejects.toThrow('invalid')
})

test('un paiement déjà annulé ne peut pas l’être à nouveau', async () => {
  await expect(
    voidPayment(dirA.id, A, payment1, 'Encore'),
  ).rejects.toThrow('already_voided')
})

test('un paiement introuvable est refusé', async () => {
  await expect(
    voidPayment(
      dirA.id,
      A,
      '00000000-0000-4000-8000-000000000000',
      'Test',
    ),
  ).rejects.toThrow('payment_not_found')
})

test('le secrétariat ne peut pas annuler', async () => {
  await expect(
    voidPayment(secA.id, A, payment2, 'Test'),
  ).rejects.toThrow('forbidden')
})

test('la dé-annulation est bloquée par la base', async () => {
  const { error } = await dirA.client
    .from('payments')
    .update({ voided_at: null })
    .eq('id', payment1)
  expect(error?.message).toContain('void_is_final')
})

test('le montant n’est pas modifiable via l’API directe', async () => {
  const { error } = await dirA.client
    .from('payments')
    .update({ amount: 1 })
    .eq('id', payment2)
  expect(error).not.toBeNull()
})