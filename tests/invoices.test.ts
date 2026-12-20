import type { SupabaseClient } from '@supabase/supabase-js'
import { beforeAll, expect, test } from 'vitest'
import { createInvoice, updateInvoice } from '../lib/server/invoices'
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
      label: 'Frais d’inscription',
      amount: '1500.00',
    })
  ).invoiceId
  invoiceA2 = (
    await createInvoice(comptA.id, A, {
      studentId: studentA2,
      label: 'Mensualité octobre',
      amount: '300.00',
    })
  ).invoiceId
  invoiceB = (
    await createInvoice(dirB.id, B, {
      studentId: studentB,
      label: 'Frais',
      amount: '200.00',
    })
  ).invoiceId
})

test('le comptable crée une facture', async () => {
  const result = await createInvoice(comptA.id, A, {
    studentId: studentA1,
    label: 'Mensualité novembre',
    amount: '300.50',
    dueDate: '2026-11-10',
  })
  expect(result.invoiceId).toBeTruthy()

  const { data, error } = await admin
    .from('invoices')
    .select('label, amount, due_date, status, created_by')
    .eq('id', result.invoiceId)
  expect(error).toBeNull()
  expect(data).toEqual([
    {
      label: 'Mensualité novembre',
      amount: 300.5,
      due_date: '2026-11-10',
      status: 'unpaid',
      created_by: comptA.id,
    },
  ])
})

test('la direction peut aussi créer', async () => {
  const result = await createInvoice(dirA.id, A, {
    studentId: studentA2,
    label: 'Frais de dossier',
    amount: '100',
  })
  expect(result.invoiceId).toBeTruthy()
})

test('un montant invalide est refusé', async () => {
  for (const amount of ['0', '-5', '10.123', 'abc', '']) {
    await expect(
      createInvoice(comptA.id, A, {
        studentId: studentA1,
        label: 'Test',
        amount,
      }),
    ).rejects.toThrow('invalid')
  }
})

test('un élève d’une autre école est refusé', async () => {
  await expect(
    createInvoice(comptA.id, A, {
      studentId: studentB,
      label: 'Test',
      amount: '100',
    }),
  ).rejects.toThrow('student_not_found')
})

test('le secrétariat est en lecture seule', async () => {
  await expect(
    createInvoice(secA.id, A, {
      studentId: studentA1,
      label: 'Test',
      amount: '100',
    }),
  ).rejects.toThrow('forbidden')

  const { error } = await secA.client.from('invoices').insert({
    school_id: A,
    student_id: studentA1,
    label: 'Test',
    amount: 100,
  })
  expect(error).not.toBeNull()
})

test('le comptable corrige une facture', async () => {
  await updateInvoice(comptA.id, A, invoiceA1, {
    label: 'Frais corrigés',
    amount: '2000.00',
  })

  const { data, error } = await admin
    .from('invoices')
    .select('label, amount')
    .eq('id', invoiceA1)
  expect(error).toBeNull()
  expect(data).toEqual([{ label: 'Frais corrigés', amount: 2000 }])
})

test('le statut n’est pas modifiable directement', async () => {
  const { error } = await comptA.client
    .from('invoices')
    .update({ status: 'paid' })
    .eq('id', invoiceA1)
  expect(error).not.toBeNull()
})

test('une facture introuvable est refusée', async () => {
  await expect(
    updateInvoice(comptA.id, A, invoiceB, { amount: '100' }),
  ).rejects.toThrow('invoice_not_found')
})

test('un parent ne voit que les factures de son enfant', async () => {
  const { data, error } = await parentA.client
    .from('invoices')
    .select('id, student_id')
  expect(error).toBeNull()
  expect(data?.every((row) => row.student_id === studentA1)).toBe(true)
  expect(data?.some((row) => row.id === invoiceA1)).toBe(true)

  const { data: other } = await parentOther.client
    .from('invoices')
    .select('id, student_id')
  expect(other?.every((row) => row.student_id === studentA2)).toBe(true)
  expect(other?.some((row) => row.id === invoiceA2)).toBe(true)
})

test('une école ne voit pas les factures d’une autre', async () => {
  const { data, error } = await dirB.client
    .from('invoices')
    .select('id')
  expect(error).toBeNull()
  expect(data).toEqual([{ id: invoiceB }])
})