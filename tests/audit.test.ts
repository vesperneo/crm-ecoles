import type { SupabaseClient } from '@supabase/supabase-js'
import { beforeAll, expect, test } from 'vitest'
import { recordGrade } from '../lib/server/grades'
import { createInvoice } from '../lib/server/invoices'
import { recordPayment } from '../lib/server/payments'
import { createStudent } from '../lib/server/students'
import {
  addMember,
  admin,
  createSchool,
  createUser,
} from './helpers'

let A: string
let B: string
let dirA: { id: string; client: SupabaseClient }
let secA: { id: string; client: SupabaseClient }
let teacherA: { id: string; client: SupabaseClient }
let comptA: { id: string; client: SupabaseClient }
let dirB: { id: string; client: SupabaseClient }
let yearA: string
let classA: string
let studentA1: string
let studentA3: string

beforeAll(async () => {
  A = await createSchool(`Ecole A ${crypto.randomUUID()}`)
  B = await createSchool(`Ecole B ${crypto.randomUUID()}`)

  const dirAUser = await createUser(`dir-a-${crypto.randomUUID()}@test.ma`)
  const secAUser = await createUser(`sec-a-${crypto.randomUUID()}@test.ma`)
  const teacherAUser = await createUser(
    `ens-a-${crypto.randomUUID()}@test.ma`,
  )
  const comptAUser = await createUser(`comp-a-${crypto.randomUUID()}@test.ma`)
  const dirBUser = await createUser(`dir-b-${crypto.randomUUID()}@test.ma`)

  dirA = dirAUser
  secA = secAUser
  teacherA = teacherAUser
  comptA = comptAUser
  dirB = dirBUser

  await addMember(A, dirA.id, 'direction')
  await addMember(A, secA.id, 'secretariat')
  await addMember(A, teacherA.id, 'enseignant')
  await addMember(A, comptA.id, 'comptable')
  await addMember(B, dirB.id, 'direction')

  const year = await admin
    .from('academic_years')
    .insert({
      school_id: A,
      label: `2026-2027-${crypto.randomUUID()}`,
      starts_on: '2026-09-01',
      ends_on: '2027-06-30',
      is_current: true,
    })
    .select('id')
    .single()
  if (year.error) throw year.error
  yearA = year.data.id as string

  const item = await admin
    .from('classes')
    .insert({
      school_id: A,
      academic_year_id: yearA,
      name: '4AP A',
      cycle: 'primaire',
      level: '4AP',
    })
    .select('id')
    .single()
  if (item.error) throw item.error
  classA = item.data.id as string

  const createdA1 = await createStudent(secA.id, A, {
    firstName: 'Lina',
    lastName: 'A1',
    cycle: 'primaire',
    level: '4AP',
  })
  studentA1 = createdA1.studentId

  const createdA3 = await createStudent(secA.id, A, {
    firstName: 'Sara',
    lastName: 'A3',
    cycle: 'primaire',
    level: '4AP',
  })
  studentA3 = createdA3.studentId

  const { error: enrollmentError } = await admin.from('enrollments').insert({
    school_id: A,
    student_id: studentA1,
    class_id: classA,
    academic_year_id: yearA,
  })
  if (enrollmentError) throw enrollmentError
})

test('la saisie d’une note est journalisée', async () => {
  const grade = await recordGrade(teacherA.id, A, {
    classId: classA,
    academicYearId: yearA,
    studentId: studentA1,
    subject: 'Mathématiques',
    value: 12,
    term: 1,
  })

  const { data, error } = await dirA.client
    .from('audit_log')
    .select('action, actor_id, target_id, school_id')
    .eq('action', 'grade.recorded')
  expect(error).toBeNull()
  expect(data).toEqual([
    {
      action: 'grade.recorded',
      actor_id: teacherA.id,
      target_id: grade.gradeId,
      school_id: A,
    },
  ])
})

test('un paiement est journalisé', async () => {
  const invoice = await createInvoice(comptA.id, A, {
    studentId: studentA1,
    label: 'Mensualité octobre',
    amount: '500.00',
  })
  const payment = await recordPayment(comptA.id, A, {
    invoiceId: invoice.invoiceId,
    amount: '100.00',
    method: 'cash',
    paidOn: '2026-10-05',
  })

  const { data, error } = await dirA.client
    .from('audit_log')
    .select('action, actor_id, target_id, school_id')
    .eq('action', 'payment.recorded')
  expect(error).toBeNull()
  expect(data).toEqual([
    {
      action: 'payment.recorded',
      actor_id: comptA.id,
      target_id: payment.paymentId,
      school_id: A,
    },
  ])
})

test('la suppression d’une facture non soldée est journalisée', async () => {
  const invoice = await createInvoice(comptA.id, A, {
    studentId: studentA1,
    label: 'Facture annulable',
    amount: '80.00',
  })

  const { error: deleteError } = await dirA.client
    .from('invoices')
    .delete()
    .eq('id', invoice.invoiceId)
  expect(deleteError).toBeNull()

  const { data, error } = await dirA.client
    .from('audit_log')
    .select('action, actor_id, target_id')
    .eq('action', 'invoice.deleted')
  expect(error).toBeNull()
  expect(data).toEqual([
    {
      action: 'invoice.deleted',
      actor_id: dirA.id,
      target_id: invoice.invoiceId,
    },
  ])
})

test('la suppression d’un élève est journalisée', async () => {
  const { error: deleteError } = await dirA.client
    .from('students')
    .delete()
    .eq('id', studentA3)
  expect(deleteError).toBeNull()

  const { data, error } = await dirA.client
    .from('audit_log')
    .select('action, actor_id, target_id')
    .eq('action', 'student.deleted')
  expect(error).toBeNull()
  expect(data).toEqual([
    {
      action: 'student.deleted',
      actor_id: dirA.id,
      target_id: studentA3,
    },
  ])
})

test('le journal est en lecture seule pour authenticated', async () => {
  const { error: updateError } = await dirA.client
    .from('audit_log')
    .update({ action: 'pirate' })
  expect(updateError).not.toBeNull()

  const { error: deleteError } = await dirA.client
    .from('audit_log')
    .delete()
  expect(deleteError).not.toBeNull()
})

test('le journal est réservé à la direction', async () => {
  const { data: secretariat } = await secA.client
    .from('audit_log')
    .select('id')
  expect(secretariat ?? []).toEqual([])

  const { data: teacher } = await teacherA.client
    .from('audit_log')
    .select('id')
  expect(teacher ?? []).toEqual([])

  const { data: schoolB } = await dirB.client
    .from('audit_log')
    .select('school_id')
  expect(
    (schoolB ?? []).every((row) => row.school_id === B),
  ).toBe(true)
  expect((schoolB ?? []).some((row) => row.school_id === A)).toBe(false)

  const { data: direction, error } = await dirA.client
    .from('audit_log')
    .select('school_id')
  expect(error).toBeNull()
  expect((direction ?? []).length).toBeGreaterThan(0)
  expect(
    (direction ?? []).every((row) => row.school_id === A),
  ).toBe(true)
})