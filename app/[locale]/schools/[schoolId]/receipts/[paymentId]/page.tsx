import Image from 'next/image'
import Link from 'next/link'
import { notFound, redirect } from 'next/navigation'
import { formatMAD } from '@/lib/format'
import type { Locale } from '@/lib/schools'
import { createSupabaseServerClient } from '@/lib/server/ssr'
import ar from '@/messages/ar.json'
import fr from '@/messages/fr.json'
import { SchoolShell } from '../../school-shell'
import { PrintButton } from '../print-button'

const messages = { fr, ar }

export const instant = false

function resolveLocale(value: string): Locale {
  if (value === 'fr' || value === 'ar') return value
  notFound()
}

type PaymentRow = {
  id: string
  receipt_no: string
  amount: number
  method: string
  paid_on: string
  reference: string | null
  invoice_id: string
  voided_at: string | null
  void_reason: string | null
}

type InvoiceRow = { id: string; label: string; student_id: string }

type StudentRow = { id: string; first_name: string; last_name: string }

type SchoolRow = {
  name: string
  logo_url: string | null
  primary_color: string | null
}

export default async function ReceiptPage({
  params,
}: {
  params: Promise<{ locale: string; schoolId: string; paymentId: string }>
}) {
  const { locale: rawLocale, schoolId, paymentId } = await params
  const locale = resolveLocale(rawLocale)
  const t = messages[locale].admin
  const methodLabels = t.methods as Record<string, string>

  const supabase = await createSupabaseServerClient()
  const {
    data: { user },
  } = await supabase.auth.getUser()
  if (!user) redirect(`/${locale}/login`)

  // Access is decided by RLS on payments (direction/comptable of the
  // school; parents of the invoice's student).
  const { data: paymentData, error: paymentError } = await supabase
    .from('payments')
    .select(
      'id, receipt_no, amount, method, paid_on, reference, invoice_id, voided_at, void_reason',
    )
    .eq('id', paymentId)
    .eq('school_id', schoolId)
    .maybeSingle()
  if (paymentError) throw paymentError
  if (!paymentData) notFound()
  const payment = paymentData as unknown as PaymentRow

  const { data: invoiceData, error: invoiceError } = await supabase
    .from('invoices')
    .select('id, label, student_id')
    .eq('id', payment.invoice_id)
    .maybeSingle()
  if (invoiceError) throw invoiceError
  if (!invoiceData) notFound()
  const invoice = invoiceData as unknown as InvoiceRow

  const { data: studentData } = await supabase
    .from('students')
    .select('id, first_name, last_name')
    .eq('id', invoice.student_id)
    .maybeSingle()
  const student = studentData as unknown as StudentRow | null

  const { data: schoolData } = await supabase
    .from('schools')
    .select('name, logo_url, primary_color')
    .eq('id', schoolId)
    .maybeSingle()
  const school = schoolData as unknown as SchoolRow | null

  const voided = payment.voided_at != null

  return (
    <SchoolShell locale={locale} schoolId={schoolId} active="payments">
      <div className="mx-auto max-w-2xl space-y-6">
        <div className="flex items-center justify-between print:hidden">
          <Link
            href={`/${locale}/schools/${schoolId}/payments`}
            className="inline-flex min-h-11 items-center rounded-lg border border-control px-4 py-2 text-sm font-medium text-foreground transition-colors duration-200 hover:border-primary hover:text-primary focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring focus-visible:ring-offset-2 focus-visible:ring-offset-background"
          >
            {t.receipt.back}
          </Link>
          <PrintButton label={t.receipt.print} />
        </div>

        <section className="rounded-2xl border border-zinc-200 bg-white p-8 text-zinc-900 print:border-0 print:p-0">
          <div className="flex items-center gap-4 border-b border-zinc-200 pb-6">
            {school?.logo_url ? (
              <Image
                src={school.logo_url}
                alt={school.name}
                width={64}
                height={64}
                className="object-contain"
              />
            ) : null}
            <p
              className="text-xl font-semibold"
              style={
                school?.primary_color
                  ? { color: school.primary_color }
                  : undefined
              }
            >
              {school?.name ?? ''}
            </p>
          </div>

          <h2 className="mt-6 text-2xl font-semibold">
            {t.receipt.title} — {payment.receipt_no}
          </h2>
          <p className="mt-1 text-sm text-zinc-500">
            {t.receipt.date} : {payment.paid_on}
          </p>

          {voided ? (
            <div className="mt-6 rounded-xl border border-red-300 bg-red-50 p-4 text-red-800 print:bg-transparent">
              <p className="font-semibold">{t.receipt.voidedBanner}</p>
              {payment.void_reason ? (
                <p className="mt-1 text-sm">
                  {t.receipt.voidReason} : {payment.void_reason}
                </p>
              ) : null}
            </div>
          ) : null}

          <dl className="mt-6 grid gap-4 sm:grid-cols-2">
            <div>
              <dt className="text-sm text-zinc-500">{t.receipt.student}</dt>
              <dd className="font-medium">
                {student
                  ? `${student.last_name} ${student.first_name}`
                  : '—'}
              </dd>
            </div>
            <div>
              <dt className="text-sm text-zinc-500">{t.receipt.invoice}</dt>
              <dd className="font-medium">{invoice.label}</dd>
            </div>
            <div>
              <dt className="text-sm text-zinc-500">{t.receipt.amount}</dt>
              <dd className="text-2xl font-semibold">
                {formatMAD(payment.amount)}
              </dd>
            </div>
            <div>
              <dt className="text-sm text-zinc-500">{t.receipt.method}</dt>
              <dd className="font-medium">
                {methodLabels[payment.method] ?? payment.method}
              </dd>
            </div>
            {payment.reference ? (
              <div>
                <dt className="text-sm text-zinc-500">
                  {t.receipt.reference}
                </dt>
                <dd className="font-medium">{payment.reference}</dd>
              </div>
            ) : null}
          </dl>
        </section>
      </div>
    </SchoolShell>
  )
}