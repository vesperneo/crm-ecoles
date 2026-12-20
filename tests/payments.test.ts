import type { SupabaseClient } from '@supabase/supabase-js'
import { beforeAll, expect, test } from 'vitest'
import { recordPayment } from '../lib/server/payments'
import { createInvoice } from '../lib/server/invoices'
import { addGuardian, createStudent } from '../lib/server/students'
import {
  addMember,
  admin,
  createSchool,
  createUser,
} from './helpers'

type TestUser = { id: string; email: string; client: SupabaseClient }

let A: string
let B: string
let dirA: TestUser
let secA: TestUser
let comptA: TestUser
let dirB: TestUser
let parentA: TestUser
let parentOther: TestUser
let studentA1: string
let studentA2: string
let studentB: string
let invoiceA1: string
let invoiceA2: string
let invoiceB: string
let paymentA1First: string
let paymentA1Second: string
let paymentB: string

beforeAll(async () => {
  A = await createSchool(`Ecole A ${crypto.randomUUID()}`)
  B = await createSchool(`Ecole B ${crypto.randomUUID()}`)
  dirA = await createUser(`dir-a-${crypto.randomUUID()}@test.ma`)
  secA = await createUser(`sec-a-${crypto.randomUUID()}@test.ma`)
  comptA = await createUser(`comp-a-${crypto.randomUUID()}@test.ma`)
  dirB = await createUser(`dir-b-${crypto.randomUUID()}@test.ma`)
  parentA = await createUser(`parent-a-${crypto.randomUUID()}@test.ma`)
  parentOther = await createUser(`parent-o-${crypto.randomUUID()}@test.ma`)

  await addMember(A, dirA.id, 'direction')
  await addMember(A, secA.id, 'secretariat')
  await addMember(A, comptA.id, 'comptable')
  await addMember(B, dirB.id, 'direction')

  const createdA1 = await createStudent(secA.id, A, {
    firstName: 'Lina',
    lastName: 'A1',
    cycle: 'primaire',
    level: 'CE1',
  })
  const createdA2 = await createStudent(secA.id, A, {
    firstName: 'Adam',
    lastName: 'A2',
    cycle: 'primaire',
    level: 'CE1',
  })
  const createdB = await createStudent(dirB.id, B, {
    firstName: 'Sara',
    lastName: 'B1',
    cycle: 'primaire',
    level: 'CE1',
  })
  studentA1 = createdA1.studentId
  studentA2 = createdA2.studentId
  studentB = createdB.studentId

  await addGuardian(dirA.id, A, studentA1, {
    firstName: 'Nadia',
    lastName: 'ParentA',
    email: parentA.email,
    relationship: 'mother',
  })
  await addGuardian(dirA.id, A, studentA2, {
    firstName: 'Karim',
    lastName: 'ParentOther',
    email: parentOther.email,
    relationship: 'father',
  })

  invoiceA1 = (
    await createInvoice(comptA.id, A, {
      studentId: studentA1,
      label: 'Mensualité octobre',
      amount: '1000.00',
    })
  ).invoiceId
  invoiceA2 = (
    await createInvoice(comptA.id, A, {
      studentId: studentA2,
      label: 'Mensualité octobre',
      amount: '200.00',
    })
  ).invoiceId
  invoiceB = (
    await createInvoice(dirB.id, B, {
      studentId: studentB,
      label: 'Frais',
      amount: '300.00',
    })
  ).invoiceId

  paymentA1First = (
    await recordPayment(comptA.id, A, {
      invoiceId: invoiceA1,
      amount: '500.00',
      method: 'cash',
      paidOn: '2026-10-01',
    })
  ).paymentId
  paymentA1Second = (
    await recordPayment(comptA.id, A, {
      invoiceId: invoiceA1,
      amount: '500.00',
      method: 'check',
      paidOn: '2026-10-02',
    })
  ).paymentId
  paymentB = (
    await recordPayment(dirB.id, B, {
      invoiceId: invoiceB,
      amount: '300.00',
      method: 'transfer',
      paidOn: '2026-10-01',
    })
  ).paymentId
})

test('les reçus sont séquentiels par école et par année', async () => {
  const { data, error } = await admin
    .from('payments')
    .select('id, receipt_no, amount, method, paid_on, recorded_by')
    .eq('school_id', A)
    .order('receipt_no')
  expect(error).toBeNull()
  expect(data).toHaveLength(2)
  expect(data?.[0].receipt_no).toBe('RC-2026-00001')
  expect(data?.[1].receipt_no).toBe('RC-2026-00002')
  expect(data?.[0].method).toBe('cash')
  expect(data?.[1].method).toBe('check')
  expect(data?.[0].paid_on).toBe('2026-10-01')
  expect(data?.[0].recorded_by).toBe(comptA.id)

  const { data: invoice } = await admin
    .from('invoices')
    .select('status')
    .eq('id', invoiceA1)
  expect(invoice?.[0].status).toBe('paid')

  const { data: schoolB } = await admin
    .from('payments')
    .select('receipt_no')
    .eq('school_id', B)
  expect(schoolB).toEqual([{ receipt_no: 'RC-2026-00001' }])
})

test('un paiement suivant reçoit le numéro suivant', async () => {
  const result = await recordPayment(comptA.id, A, {
    invoiceId: invoiceA2,
    amount: '100.00',
    method: 'cash',
    paidOn: '2026-10-05',
  })
  expect(result.receiptNo).toBe('RC-2026-00003')
  expect(result.paymentId).toBeTruthy()

  const { data } = await admin
    .from('invoices')
    .select('status')
    .eq('id', invoiceA2)
  expect(data?.[0].status).toBe('partial')
})

test('un dépassement solve la facture', async () => {
  const result = await recordPayment(comptA.id, A, {
    invoiceId: invoiceA2,
    amount: '150.00',
    method: 'cash',
    paidOn: '2026-10-06',
  })
  expect(result.receiptNo).toBe('RC-2026-00004')

  const { data } = await admin
    .from('invoices')
    .select('status')
    .eq('id', invoiceA2)
  expect(data?.[0].status).toBe('paid')
})

test('un moyen de paiement invalide est refusé', async () => {
  await expect(
    recordPayment(comptA.id, A, {
      invoiceId: invoiceA2,
      amount: '10.00',
      method: 'crypto' as 'cash',
    }),
  ).rejects.toThrow('invalid')
})

test('un montant invalide est refusé', async () => {
  for (const amount of ['0', 'abc', '10.123']) {
    await expect(
      recordPayment(comptA.id, A, {
        invoiceId: invoiceA2,
        amount,
        method: 'cash',
      }),
    ).rejects.toThrow('invalid')
  }
})

test('une facture d’une autre école est refusée', async () => {
  await expect(
    recordPayment(comptA.id, A, {
      invoiceId: invoiceB,
      amount: '10.00',
      method: 'cash',
    }),
  ).rejects.toThrow('invoice_not_found')
})

test('le journal des paiements est immuable', async () => {
  const { error: updateError } = await comptA.client
    .from('payments')
    .update({ amount: 1 })
    .eq('id', paymentA1First)
  expect(updateError).not.toBeNull()

  const { error: deleteError } = await comptA.client
    .from('payments')
    .delete()
    .eq('id', paymentA1Second)
  expect(deleteError).not.toBeNull()
})

test('le secrétariat ne peut pas enregistrer de paiement', async () => {
  await expect(
    recordPayment(secA.id, A, {
      invoiceId: invoiceA1,
      amount: '10.00',
      method: 'cash',
    }),
  ).rejects.toThrow('forbidden')

  const { error } = await secA.client.from('payments').insert({
    school_id: A,
    invoice_id: invoiceA1,
    amount: 10,
    method: 'cash',
    paid_on: '2026-10-10',
    receipt_no: 'RC-2026-99999',
  })
  expect(error).not.toBeNull()
})

test('un parent voit les paiements de son enfant', async () => {
  const { data, error } = await parentA.client
    .from('payments')
    .select('receipt_no')
    .order('receipt_no')
  expect(error).toBeNull()
  expect(data).toEqual([
    { receipt_no: 'RC-2026-00001' },
    { receipt_no: 'RC-2026-00002' },
  ])

  const { data: other } = await parentOther.client
    .from('payments')
    .select('receipt_no')
    .order('receipt_no')
  expect(other).toEqual([
    { receipt_no: 'RC-2026-00003' },
    { receipt_no: 'RC-2026-00004' },
  ])
})

test('une école ne voit pas les paiements d’une autre', async () => {
  const { data, error } = await dirB.client
    .from('payments')
    .select('id')
  expect(error).toBeNull()
  expect(data).toEqual([{ id: paymentB }])
})

test('une facture non soldée peut être supprimée, pas une facture payée', async () => {
  const removable = (
    await createInvoice(comptA.id, A, {
      studentId: studentA1,
      label: 'Facture annulable',
      amount: '50.00',
    })
  ).invoiceId

  const { data: deletedRemovable, error: deleteError } = await comptA.client
    .from('invoices')
    .delete()
    .eq('id', removable)
    .select('id')
  expect(deleteError).toBeNull()
  expect(deletedRemovable).toEqual([{ id: removable }])

  const { data: deletedPaid, error: paidDeleteError } = await comptA.client
    .from('invoices')
    .delete()
    .eq('id', invoiceA1)
    .select('id')
  expect(paidDeleteError).toBeNull()
  expect(deletedPaid ?? []).toEqual([])

  const { data: stillExists } = await comptA.client
    .from('invoices')
    .select('id')
    .eq('id', invoiceA1)
  expect(stillExists).toEqual([{ id: invoiceA1 }])
})