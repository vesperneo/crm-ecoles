import type { SupabaseClient } from '@supabase/supabase-js'
import { formatMAD } from '../format'
import { assertActiveSchoolStaff, getAdmin } from './admin'
import { parseAmount } from './invoices'
import { insertNotifications } from './notifications'

export type PaymentMethod = 'cash' | 'check' | 'transfer'

export type RecordPaymentInput = {
  invoiceId: string
  amount: string
  method: PaymentMethod
  reference?: string | null
  paidOn?: string | null
}

export type RecordedPayment = { paymentId: string; receiptNo: string }

export async function voidPayment(
  callerId: string,
  schoolId: string,
  paymentId: string,
  reason: string,
): Promise<void> {
  await assertActiveSchoolStaff(callerId, schoolId, [
    'direction',
    'comptable',
  ])

  const id = clean(paymentId)
  if (!id) throw new Error('invalid')
  const trimmedReason = clean(reason)
  if (!trimmedReason) throw new Error('invalid')

  const admin = getAdmin()
  const { data: payment, error: selectError } = await admin
    .from('payments')
    .select('id, voided_at')
    .eq('id', id)
    .eq('school_id', schoolId)
    .maybeSingle()
  if (selectError) throw selectError
  if (!payment) throw new Error('payment_not_found')
  if ((payment as { voided_at: string | null }).voided_at != null) {
    throw new Error('already_voided')
  }

  const { error } = await admin
    .from('payments')
    .update({
      voided_at: new Date().toISOString(),
      voided_by: callerId,
      void_reason: trimmedReason,
    })
    .eq('id', id)
    .eq('school_id', schoolId)
  if (error) throw error
}

function clean(value: string | null | undefined): string {
  return (value ?? '').trim()
}

function parsePaidOn(value: string | null | undefined): string {
  if (value == null || !value.trim()) {
    return new Date().toISOString().slice(0, 10)
  }
  const trimmed = value.trim()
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

function parseMethod(value: string): PaymentMethod {
  if (value === 'cash' || value === 'check' || value === 'transfer') {
    return value
  }
  throw new Error('invalid')
}

export async function recordPayment(
  callerId: string,
  schoolId: string,
  input: RecordPaymentInput,
): Promise<RecordedPayment> {
  await assertActiveSchoolStaff(callerId, schoolId, [
    'direction',
    'comptable',
  ])

  const invoiceId = clean(input.invoiceId)
  if (!invoiceId) throw new Error('invalid')

  const amount = parseAmount(input.amount)
  const method = parseMethod(clean(input.method))
  const paidOn = parsePaidOn(input.paidOn)
  const reference = clean(input.reference) || null

  const admin = getAdmin()

  const { data: invoice, error: invoiceError } = await admin
    .from('invoices')
    .select('id')
    .eq('id', invoiceId)
    .eq('school_id', schoolId)
    .maybeSingle()
  if (invoiceError) throw invoiceError
  if (!invoice) throw new Error('invoice_not_found')

  const year = Number(paidOn.slice(0, 4))

  const { data: receiptData, error: receiptError } = await admin.rpc(
    'next_receipt_number',
    { p_school: schoolId, p_year: year },
  )
  if (receiptError) throw receiptError
  if (typeof receiptData !== 'string' || !receiptData) {
    throw new Error('invalid')
  }

  const { data: payment, error: paymentError } = await admin
    .from('payments')
    .insert({
      school_id: schoolId,
      invoice_id: invoiceId,
      amount,
      method,
      reference,
      paid_on: paidOn,
      receipt_no: receiptData,
      recorded_by: callerId,
    })
    .select('id')
    .single()

  if (paymentError) {
    const message = paymentError.message ?? ''
    if (message.includes('violates foreign key constraint')) {
      throw new Error('invoice_not_found')
    }
    throw paymentError
  }

  await notifyPaymentRecorded(admin, callerId, schoolId, {
    paymentId: payment.id as string,
    invoiceId,
    amount,
    method,
    paidOn,
    receiptNo: receiptData,
  })

  return { paymentId: payment.id as string, receiptNo: receiptData }
}

/**
 * Best-effort trigger (lot 13): notifies the school's direction + comptable
 * (except the caller) that a payment was recorded. The payment is already
 * committed — a notification failure must never fail it.
 */
async function notifyPaymentRecorded(
  admin: SupabaseClient,
  actorId: string,
  schoolId: string,
  input: {
    paymentId: string
    invoiceId: string
    amount: string
    method: PaymentMethod
    paidOn: string
    receiptNo: string
  },
): Promise<void> {
  try {
    const { data: members, error } = await admin
      .from('memberships')
      .select('user_id')
      .eq('school_id', schoolId)
      .in('role', ['direction', 'comptable'])
      .neq('user_id', actorId)
    if (error) throw error

    const userIds = [
      ...new Set((members ?? []).map((row) => row.user_id as string)),
    ]
    if (userIds.length === 0) return

    await insertNotifications(
      userIds.map((userId) => ({
        schoolId,
        userId,
        type: 'payment_recorded' as const,
        title: `Paiement enregistré — ${input.receiptNo}`,
        body: `Montant : ${formatMAD(input.amount)} · Méthode : ${input.method}`,
        payload: {
          payment_id: input.paymentId,
          invoice_id: input.invoiceId,
          amount: input.amount,
          method: input.method,
          paid_on: input.paidOn,
          receipt_no: input.receiptNo,
        },
        createdBy: actorId,
      })),
    )
  } catch {
    // Best-effort: the payment stays recorded, the notification is lost.
  }
}