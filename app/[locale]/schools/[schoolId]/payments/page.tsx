import Link from 'next/link'
import { notFound, redirect } from 'next/navigation'
import { formatMAD } from '@/lib/format'
import { listMySchools, type Locale } from '@/lib/schools'
import { createSupabaseServerClient } from '@/lib/server/ssr'
import {
  cardClass,
  inputClass,
  labelClass,
  secondaryButtonClass,
} from '@/lib/ui'
import ar from '@/messages/ar.json'
import fr from '@/messages/fr.json'
import { ActionForm } from '../action-form'
import { recordPaymentAction, voidPaymentAction } from '../actions'
import { SchoolShell } from '../school-shell'

const messages = { fr, ar }

export const instant = false

function resolveLocale(value: string): Locale {
  if (value === 'fr' || value === 'ar') return value
  notFound()
}

type StudentRow = { id: string; first_name: string; last_name: string }

type InvoiceRow = {
  id: string
  student_id: string
  label: string
  amount: number
  status: string
}

type PaymentRow = {
  id: string
  receipt_no: string
  amount: number
  method: string
  paid_on: string
  invoice_id: string
  voided_at: string | null
  void_reason: string | null
}

export default async function PaymentsPage({
  params,
}: {
  params: Promise<{ locale: string; schoolId: string }>
}) {
  const { locale: rawLocale, schoolId } = await params
  const locale = resolveLocale(rawLocale)
  const t = messages[locale].admin
  const methodLabels = t.methods as Record<string, string>

  const supabase = await createSupabaseServerClient()
  const {
    data: { user },
  } = await supabase.auth.getUser()
  if (!user) redirect(`/${locale}/login`)

  const schools = await listMySchools(supabase)
  const school = schools.find((item) => item.id === schoolId)
  if (!school) notFound()
  // Writing payments is direction + comptable; secretariat reads the journal.
  const canWriteAccounting = school.roles.some(
    (role) => role === 'direction' || role === 'comptable',
  )

  const { data: studentData, error: studentError } = await supabase
    .from('students')
    .select('id, first_name, last_name')
    .eq('school_id', schoolId)
    .order('last_name')
    .order('first_name')
  if (studentError) throw studentError

  const { data: invoiceData, error: invoiceError } = await supabase
    .from('invoices')
    .select('id, student_id, label, amount, status')
    .eq('school_id', schoolId)
    .order('created_at', { ascending: false })
  if (invoiceError) throw invoiceError

  const { data: paymentData, error: paymentError } = await supabase
    .from('payments')
    .select(
      'id, receipt_no, amount, method, paid_on, invoice_id, voided_at, void_reason',
    )
    .eq('school_id', schoolId)
    .order('created_at', { ascending: false })
    .limit(100)
  if (paymentError) throw paymentError

  const students = (studentData ?? []) as unknown as StudentRow[]
  const invoices = (invoiceData ?? []) as unknown as InvoiceRow[]
  const payments = (paymentData ?? []) as unknown as PaymentRow[]

  const studentById = new Map(students.map((s) => [s.id, s]))
  const invoiceById = new Map(invoices.map((i) => [i.id, i]))

  const studentName = (studentId: string): string => {
    const student = studentById.get(studentId)
    return student ? `${student.last_name} ${student.first_name}` : '—'
  }

  const invoiceLabel = (invoiceId: string): string => {
    const invoice = invoiceById.get(invoiceId)
    return invoice ? invoice.label : '—'
  }

  const unsettledInvoices = invoices.filter(
    (invoice) => invoice.status !== 'paid',
  )

  const journalSection = (
    <section className={cardClass}>
      {payments.length === 0 ? (
        <p className="text-sm text-muted-foreground">
          {t.payments.list.empty}
        </p>
      ) : (
        <ul className="divide-y divide-border">
          {payments.map((payment) => {
            const voided = payment.voided_at != null
            return (
              <li key={payment.id} className="py-3 first:pt-0 last:pb-0">
                <details>
                  <summary className="cursor-pointer">
                    <div className="flex flex-wrap items-center justify-between gap-2">
                      <div>
                        <p className="font-medium text-foreground">
                          {payment.receipt_no} — {formatMAD(payment.amount)}
                        </p>
                        <p className="text-sm text-muted-foreground">
                          {studentName(
                            invoiceById.get(payment.invoice_id)
                              ?.student_id ?? '',
                          )}{' '}
                          — {invoiceLabel(payment.invoice_id)}
                        </p>
                      </div>
                      <div className="text-end">
                        <p className="text-sm text-muted-foreground">
                          {payment.paid_on}
                        </p>
                        {voided ? (
                          <span className="rounded-full bg-danger-soft px-3 py-1 text-xs font-medium text-danger-soft-foreground">
                            {t.payments.voidedBadge}
                          </span>
                        ) : (
                          <p className="text-sm font-medium text-foreground">
                            {methodLabels[payment.method] ?? payment.method}
                          </p>
                        )}
                      </div>
                    </div>
                  </summary>

                  <div className="mt-3 space-y-3 border-s-2 border-border ps-4">
                    <dl className="grid gap-1 text-sm sm:grid-cols-2">
                      <div className="text-muted-foreground">
                        {t.payments.list.method} :{' '}
                        <span className="text-foreground">
                          {methodLabels[payment.method] ?? payment.method}
                        </span>
                      </div>
                      {voided ? (
                        <div className="text-danger-soft-foreground sm:col-span-2">
                          {t.payments.voidedOn}{' '}
                          {payment.voided_at?.slice(0, 10)} —{' '}
                          {t.payments.voidReason} : {payment.void_reason}
                        </div>
                      ) : null}
                    </dl>

                    <div className="flex flex-wrap items-start gap-3">
                      <Link
                        href={`/${locale}/schools/${schoolId}/receipts/${payment.id}`}
                        className="inline-flex min-h-11 items-center justify-center rounded-lg border border-control px-4 text-xs font-semibold text-foreground transition-colors duration-200 hover:border-primary hover:text-primary focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring focus-visible:ring-offset-2 focus-visible:ring-offset-card"
                      >
                        {t.payments.receiptLink}
                      </Link>

                      {canWriteAccounting && !voided ? (
                        <div className="min-w-56 flex-1">
                          <ActionForm
                            action={voidPaymentAction}
                            submitLabel={t.payments.void}
                            pendingLabel={t.payments.voidPending}
                            errorMessages={t.errors}
                            successMessages={t.success}
                          >
                            <input
                              type="hidden"
                              name="locale"
                              value={locale}
                            />
                            <input
                              type="hidden"
                              name="schoolId"
                              value={schoolId}
                            />
                            <input
                              type="hidden"
                              name="paymentId"
                              value={payment.id}
                            />
                            <input
                              name="reason"
                              required
                              placeholder={t.payments.voidReason}
                              className={inputClass}
                            />
                          </ActionForm>
                        </div>
                      ) : null}
                    </div>
                  </div>
                </details>
              </li>
            )
          })}
        </ul>
      )}
    </section>
  )

  return (
    <SchoolShell locale={locale} schoolId={schoolId} active="payments">
      <div className="space-y-6">
        <header className="flex flex-wrap items-start justify-between gap-3">
          <div>
            <h2 className="text-xl font-semibold tracking-tight text-foreground">
              {t.payments.title}
            </h2>
            <p className="mt-1 text-sm text-muted-foreground">
              {t.payments.subtitle}
            </p>
          </div>
          {canWriteAccounting ? (
            <form
              method="get"
              action={`/api/schools/${schoolId}/accounting/export`}
              className="rounded-xl border border-border bg-card p-4 shadow-sm"
            >
              <p className="text-sm font-semibold text-foreground">
                {t.payments.export.title}
              </p>
              <p className="mt-0.5 text-xs text-muted-foreground">
                {t.payments.export.hint}
              </p>
              <div className="mt-2 flex flex-wrap items-end gap-2">
                <div className="w-40 space-y-1">
                  <label htmlFor="accounting-export-from" className={labelClass}>
                    {t.payments.export.from}
                  </label>
                  <input
                    id="accounting-export-from"
                    name="from"
                    type="date"
                    className={inputClass}
                  />
                </div>
                <div className="w-40 space-y-1">
                  <label htmlFor="accounting-export-to" className={labelClass}>
                    {t.payments.export.to}
                  </label>
                  <input
                    id="accounting-export-to"
                    name="to"
                    type="date"
                    className={inputClass}
                  />
                </div>
                <button type="submit" className={secondaryButtonClass}>
                  {t.payments.export.submit}
                </button>
              </div>
            </form>
          ) : null}
        </header>

        {canWriteAccounting ? (
          <div className="grid gap-6 lg:grid-cols-2">
            <section className={cardClass}>
              {unsettledInvoices.length === 0 ? (
                <p className="text-sm text-muted-foreground">
                  {t.payments.noUnpaidInvoice}
                </p>
              ) : (
                <ActionForm
                  action={recordPaymentAction}
                  submitLabel={t.payments.form.submit}
                  pendingLabel={t.payments.form.pending}
                  errorMessages={t.errors}
                  successMessages={t.success}
                >
                  <input type="hidden" name="locale" value={locale} />
                  <input type="hidden" name="schoolId" value={schoolId} />

                  <div className="space-y-2">
                    <label
                      htmlFor="payment-invoice"
                      className={labelClass}
                    >
                      {t.payments.form.invoice}
                    </label>
                    <select
                      id="payment-invoice"
                      name="invoiceId"
                      required
                      defaultValue=""
                      className={inputClass}
                    >
                      <option value="" disabled>
                        {t.select}
                      </option>
                      {unsettledInvoices.map((invoice) => (
                        <option key={invoice.id} value={invoice.id}>
                          {studentName(invoice.student_id)} — {invoice.label} (
                          {formatMAD(invoice.amount)})
                        </option>
                      ))}
                    </select>
                  </div>

                  <div className="grid gap-4 sm:grid-cols-2">
                    <div className="space-y-2">
                      <label
                        htmlFor="payment-amount"
                        className={labelClass}
                      >
                        {t.payments.form.amount}
                      </label>
                      <input
                        id="payment-amount"
                        name="amount"
                        type="number"
                        step="0.01"
                        min="0.01"
                        max="99999999.99"
                        required
                        className={inputClass}
                      />
                    </div>
                    <div className="space-y-2">
                      <label
                        htmlFor="payment-method"
                        className={labelClass}
                      >
                        {t.payments.form.method}
                      </label>
                      <select
                        id="payment-method"
                        name="method"
                        required
                        defaultValue="cash"
                        className={inputClass}
                      >
                        <option value="cash">{methodLabels.cash}</option>
                        <option value="check">{methodLabels.check}</option>
                        <option value="transfer">
                          {methodLabels.transfer}
                        </option>
                      </select>
                    </div>
                  </div>

                  <div className="grid gap-4 sm:grid-cols-2">
                    <div className="space-y-2">
                      <label
                        htmlFor="payment-reference"
                        className={labelClass}
                      >
                        {t.payments.form.reference}
                      </label>
                      <input
                        id="payment-reference"
                        name="reference"
                        className={inputClass}
                      />
                    </div>
                    <div className="space-y-2">
                      <label
                        htmlFor="payment-paid-on"
                        className={labelClass}
                      >
                        {t.payments.form.paidOn}
                      </label>
                      <input
                        id="payment-paid-on"
                        name="paidOn"
                        type="date"
                        className={inputClass}
                      />
                    </div>
                  </div>
                </ActionForm>
              )}
            </section>

            {journalSection}
          </div>
        ) : (
          journalSection
        )}
      </div>
    </SchoolShell>
  )
}