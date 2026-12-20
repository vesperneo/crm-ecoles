import {
  assertActiveSchoolStaff,
  assertStudentInSchool,
  getAdmin,
} from './admin'

export type CreateInvoiceInput = {
  studentId: string
  label: string
  amount: string
  dueDate?: string | null
}

export type CreatedInvoice = { invoiceId: string }

export type UpdateInvoiceInput = {
  label?: string
  amount?: string
  dueDate?: string | null
}

function clean(value: string | null | undefined): string {
  return (value ?? '').trim()
}

export function parseAmount(value: string): string {
  const trimmed = clean(value)
  const match = /^(\d{1,8})(?:\.(\d{1,2}))?$/.exec(trimmed)
  if (!match) throw new Error('invalid')
  const whole = Number(match[1])
  const fraction = match[2] ? Number(match[2]) : 0
  if (whole === 0 && fraction === 0) throw new Error('invalid')
  return trimmed
}

function parseDueDate(value: string | null | undefined): string | null {
  if (value == null) return null
  const trimmed = value.trim()
  if (!trimmed) return null
  if (!/^\d{4}-\d{2}-\d{2}$/.test(trimmed)) throw new Error('invalid')
  const date = new Date(`${trimmed}T00:00:00Z`)
  if (
    Number.isNaN(date.getTime()) ||
    date.toISOString().slice(0, 10) !== trimmed
  ) {
    throw new Error('invalid')
  }
  return trimmed
}

export async function createInvoice(
  callerId: string,
  schoolId: string,
  input: CreateInvoiceInput,
): Promise<CreatedInvoice> {
  await assertActiveSchoolStaff(callerId, schoolId, [
    'direction',
    'comptable',
  ])

  const studentId = clean(input.studentId)
  const label = clean(input.label)
  if (!studentId || !label) throw new Error('invalid')

  const amount = parseAmount(input.amount)
  const dueDate = parseDueDate(input.dueDate)

  const admin = getAdmin()
  await assertStudentInSchool(schoolId, studentId)

  const { data, error } = await admin
    .from('invoices')
    .insert({
      school_id: schoolId,
      student_id: studentId,
      label,
      amount,
      due_date: dueDate,
      created_by: callerId,
    })
    .select('id')
    .single()

  if (error) {
    const message = error.message ?? ''
    if (message.includes('violates check constraint')) {
      throw new Error('invalid')
    }
    throw error
  }

  return { invoiceId: data.id as string }
}

export async function updateInvoice(
  callerId: string,
  schoolId: string,
  invoiceId: string,
  input: UpdateInvoiceInput,
): Promise<void> {
  await assertActiveSchoolStaff(callerId, schoolId, [
    'direction',
    'comptable',
  ])

  const id = clean(invoiceId)
  if (!id) throw new Error('invalid')

  const patch: {
    label?: string
    amount?: string
    due_date?: string | null
  } = {}

  if (input.label !== undefined) {
    const label = clean(input.label)
    if (!label) throw new Error('invalid')
    patch.label = label
  }
  if (input.amount !== undefined) {
    patch.amount = parseAmount(input.amount)
  }
  if (input.dueDate !== undefined) {
    patch.due_date = parseDueDate(input.dueDate)
  }
  if (Object.keys(patch).length === 0) throw new Error('invalid')

  const admin = getAdmin()
  const { data: existing, error: existingError } = await admin
    .from('invoices')
    .select('id')
    .eq('id', id)
    .eq('school_id', schoolId)
    .maybeSingle()
  if (existingError) throw existingError
  if (!existing) throw new Error('invoice_not_found')

  const { error } = await admin
    .from('invoices')
    .update(patch)
    .eq('id', id)
    .eq('school_id', schoolId)
  if (error) {
    const message = error.message ?? ''
    if (message.includes('violates check constraint')) {
      throw new Error('invalid')
    }
    throw error
  }
}