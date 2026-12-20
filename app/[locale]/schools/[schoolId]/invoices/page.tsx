import Link from 'next/link'
import { notFound, redirect } from 'next/navigation'
import { listMySchools, type Locale } from '@/lib/schools'
import { createSupabaseServerClient } from '@/lib/server/ssr'
import { cardClass, inputClass, labelClass } from '@/lib/ui'
import ar from '@/messages/ar.json'
import fr from '@/messages/fr.json'
import { ActionForm } from '../action-form'
import { createInvoiceAction, updateInvoiceAction } from '../actions'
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
  due_date: string | null
  status: string
}

type PaymentRow = {
  id: string
  receipt_no: string
  amount: number
  method: string
  paid_on: string
  voided_at: string | null
}

export default async function InvoicesPage({
  params,
  searchParams,
}: {
  params: Promise<{ locale: string; schoolId: string }>
  searchParams: Promise<{ [key: string]: string | string[] | undefined }>
}) {
  const { locale: rawLocale, schoolId } = await params
  const { view } = await searchParams
  const viewId = typeof view === 'string' && view ? view : null
  const locale = resolveLocale(rawLocale)
  const t = messages[locale].admin
  const invoiceStatuses = t.invoices.list.statuses as Record<string, string>
  const methodLabels = t.methods as Record<string, string>

  const supabase = await createSupabaseServerClient()
  const {
    data: { user },
  } = await supabase.auth.getUser()
  if (!user) redirect(`/${locale}/login`)

  const schools = await listMySchools(supabase)
  const school = schools.find((item) => item.id === schoolId)
  if (!school) notFound()
  // Invoice editing is direction + comptable; secretariat reads only.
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
    .select('id, student_id, label, amount, due_date, status')
    .eq('school_id', schoolId)
    .order('created_at', { ascending: false })
    .limit(100)
  if (invoiceError) throw invoiceError

  const students = (studentData ?? []) as unknown as StudentRow[]
  const invoices = (invoiceData ?? []) as unknown as InvoiceRow[]

  const studentById = new Map(students.map((s) => [s.id, s]))
  const studentName = (studentId: string): string => {
    const student = studentById.get(studentId)
    return student ? `${student.last_name} ${student.first_name}` : '—'
  }

  let detail:
    | { invoice: InvoiceRow; payments: PaymentRow[]; paid: number }
    | null = null

  if (viewId) {
    const { data: detailData, error: detailError } = await supabase
      .from('invoices')
      .select('id, student_id, label, amount, due_date, status')
      .eq('id', viewId)
      .eq('school_id', schoolId)
      .maybeSingle()
    if (detailError) throw detailError
    if (!detailData) notFound()

    const { data: paymentData, error: paymentError } = await supabase
      .from('payments')
      .select('id, receipt_no, amount, method, paid_on, voided_at')
      .eq('school_id', schoolId)
      .eq('invoice_id', viewId)
      .order('receipt_no')
    if (paymentError) throw paymentError

    const invoice = detailData as unknown as InvoiceRow
    const payments = (paymentData ?? []) as unknown as PaymentRow[]
    // Voided payments no longer count toward the paid total.
    const paid = payments
      .filter((payment) => payment.voided_at == null)
      .reduce((total, payment) => total + payment.amount, 0)
    detail = { invoice, payments, paid }
  }

  const statusBadgeClass = (status: string): string => {
    if (status === 'paid') {
      return 'rounded-full bg-emerald-50 px-3 py-1 text-xs font-medium text-emerald-800 dark:bg-emerald-950/60 dark:text-emerald-300'
    }
    if (status === 'partial') {
      return 'rounded-full bg-amber-50 px-3 py-1 text-xs font-medium text-amber-800 dark:bg-amber-950/60 dark:text-amber-300'
    }
    return 'rounded-full bg-red-50 px-3 py-1 text-xs font-medium text-red-700 dark:bg-red-950/60 dark:text-red-300'
  }

  return (
    <SchoolShell locale={locale} schoolId={schoolId} active="invoices">
      <div className="space-y-6">
        <header>
          <h2 className="text-xl font-semibold tracking-tight text-zinc-950 dark:text-white">
            {t.invoices.title}
          </h2>
          <p className="mt-1 text-sm text-zinc-600 dark:text-zinc-400">
            {t.invoices.subtitle}
          </p>
        </header>

        {detail ? (
          <section className={cardClass}>
            <Link
              href={`/${locale}/schools/${schoolId}/invoices`}
              className="text-sm font-medium text-emerald-700 transition hover:text-emerald-800 dark:text-emerald-400"
            >
              {t.invoices.detail.back}
            </Link>
            <div className="mt-3 flex flex-wrap items-center justify-between gap-3">
              <div>
                <h3 className="text-lg font-semibold text-zinc-950 dark:text-white">
                  {detail.invoice.label}
                </h3>
                <p className="text-sm text-zinc-500 dark:text-zinc-400">
                  {studentName(detail.invoice.student_id)}
                  {detail.invoice.due_date
                    ? ` · ${t.invoices.detail.dueDate} : ${detail.invoice.due_date}`
                    : ''}
                </p>
              </div>
              <span className={statusBadgeClass(detail.invoice.status)}>
                {invoiceStatuses[detail.invoice.status] ??
                  detail.invoice.status}
              </span>
            </div>

            <dl className="mt-4 grid gap-2 text-sm sm:grid-cols-3">
              <div>
                <dt className="text-zinc-500 dark:text-zinc-400">
                  {t.invoices.detail.amount}
                </dt>
                <dd className="font-semibold text-zinc-950 dark:text-white">
                  {detail.invoice.amount}
                </dd>
              </div>
              <div>
                <dt className="text-zinc-500 dark:text-zinc-400">
                  {t.invoices.detail.paid}
                </dt>
                <dd className="font-semibold text-zinc-950 dark:text-white">
                  {detail.paid}
                </dd>
              </div>
              <div>
                <dt className="text-zinc-500 dark:text-zinc-400">
                  {t.invoices.detail.remaining}
                </dt>
                <dd className="font-semibold text-zinc-950 dark:text-white">
                  {detail.invoice.amount - detail.paid}
                </dd>
              </div>
            </dl>

            <h4 className="mt-6 text-sm font-semibold text-zinc-950 dark:text-white">
              {t.invoices.detail.payments}
            </h4>
            {detail.payments.length === 0 ? (
              <p className="mt-2 text-sm text-zinc-500 dark:text-zinc-400">
                {t.invoices.detail.noPayments}
              </p>
            ) : (
              <table className="mt-2 w-full text-sm">
                <thead>
                  <tr className="border-b border-zinc-200 text-zinc-500 dark:border-zinc-800 dark:text-zinc-400">
                    <th className="py-2 text-start font-medium">
                      {t.invoices.detail.receipt}
                    </th>
                    <th className="py-2 text-start font-medium">
                      {t.invoices.detail.date}
                    </th>
                    <th className="py-2 text-start font-medium">
                      {t.invoices.detail.method}
                    </th>
                    <th className="py-2 text-start font-medium">
                      {t.invoices.detail.amount}
                    </th>
                  </tr>
                </thead>
                <tbody className="divide-y divide-zinc-100 dark:divide-zinc-900">
                  {detail.payments.map((payment) => (
                    <tr key={payment.id}>
                      <td className="py-2 text-zinc-800 dark:text-zinc-200">
                        <Link
                          href={`/${locale}/schools/${schoolId}/receipts/${payment.id}`}
                          className="text-emerald-700 transition hover:text-emerald-800 dark:text-emerald-400"
                        >
                          {payment.receipt_no}
                        </Link>
                        {payment.voided_at != null ? (
                          <span className="ms-2 rounded-full bg-red-50 px-2 py-0.5 text-xs font-medium text-red-700 dark:bg-red-950/60 dark:text-red-300">
                            {t.payments.voidedBadge}
                          </span>
                        ) : null}
                      </td>
                      <td className="py-2 text-zinc-800 dark:text-zinc-200">
                        {payment.paid_on}
                      </td>
                      <td className="py-2 text-zinc-800 dark:text-zinc-200">
                        {methodLabels[payment.method] ?? payment.method}
                      </td>
                      <td className="py-2 text-zinc-800 dark:text-zinc-200">
                        {payment.amount}
                      </td>
                    </tr>
                  ))}
                </tbody>
              </table>
            )}

            {canWriteAccounting ? (
              <div className="mt-6 border-t border-zinc-200 pt-6 dark:border-zinc-800">
                <h4 className="text-sm font-semibold text-zinc-950 dark:text-white">
                  {t.invoices.edit.title}
                </h4>
                <div className="mt-3">
                  <ActionForm
                    action={updateInvoiceAction}
                    submitLabel={t.invoices.edit.submit}
                    pendingLabel={t.invoices.edit.pending}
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
                      name="invoiceId"
                      value={detail.invoice.id}
                    />

                    <div className="space-y-2">
                      <label
                        htmlFor="invoice-edit-label"
                        className={labelClass}
                      >
                        {t.invoices.form.label}
                      </label>
                      <input
                        id="invoice-edit-label"
                        name="label"
                        defaultValue={detail.invoice.label}
                        required
                        className={inputClass}
                      />
                    </div>

                    <div className="grid gap-4 sm:grid-cols-2">
                      <div className="space-y-2">
                        <label
                          htmlFor="invoice-edit-amount"
                          className={labelClass}
                        >
                          {t.invoices.form.amount}
                        </label>
                        <input
                          id="invoice-edit-amount"
                          name="amount"
                          type="number"
                          step="0.01"
                          min="0.01"
                          max="99999999.99"
                          defaultValue={detail.invoice.amount}
                          required
                          className={inputClass}
                        />
                      </div>
                      <div className="space-y-2">
                        <label
                          htmlFor="invoice-edit-due-date"
                          className={labelClass}
                        >
                          {t.invoices.form.dueDate}
                        </label>
                        <input
                          id="invoice-edit-due-date"
                          name="dueDate"
                          type="date"
                          defaultValue={detail.invoice.due_date ?? ''}
                          className={inputClass}
                        />
                      </div>
                    </div>
                  </ActionForm>
                </div>
              </div>
            ) : null}
          </section>
        ) : null}

        <div className="grid gap-6 lg:grid-cols-2">
          <section className={cardClass}>
            <ActionForm
              action={createInvoiceAction}
              submitLabel={t.invoices.form.submit}
              pendingLabel={t.invoices.form.pending}
              errorMessages={t.errors}
              successMessages={t.success}
            >
              <input type="hidden" name="locale" value={locale} />
              <input type="hidden" name="schoolId" value={schoolId} />

              <div className="space-y-2">
                <label htmlFor="invoice-student" className={labelClass}>
                  {t.invoices.form.student}
                </label>
                <select
                  id="invoice-student"
                  name="studentId"
                  required
                  defaultValue=""
                  className={inputClass}
                >
                  <option value="" disabled>
                    {t.select}
                  </option>
                  {students.map((student) => (
                    <option key={student.id} value={student.id}>
                      {student.last_name} {student.first_name}
                    </option>
                  ))}
                </select>
              </div>

              <div className="space-y-2">
                <label htmlFor="invoice-label" className={labelClass}>
                  {t.invoices.form.label}
                </label>
                <input
                  id="invoice-label"
                  name="label"
                  required
                  className={inputClass}
                />
              </div>

              <div className="grid gap-4 sm:grid-cols-2">
                <div className="space-y-2">
                  <label htmlFor="invoice-amount" className={labelClass}>
                    {t.invoices.form.amount}
                  </label>
                  <input
                    id="invoice-amount"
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
                  <label htmlFor="invoice-due-date" className={labelClass}>
                    {t.invoices.form.dueDate}
                  </label>
                  <input
                    id="invoice-due-date"
                    name="dueDate"
                    type="date"
                    className={inputClass}
                  />
                </div>
              </div>
            </ActionForm>
          </section>

          <section className={cardClass}>
            {invoices.length === 0 ? (
              <p className="text-sm text-zinc-500 dark:text-zinc-400">
                {t.invoices.list.empty}
              </p>
            ) : (
              <ul className="divide-y divide-zinc-200 dark:divide-zinc-800">
                {invoices.map((invoice) => (
                  <li
                    key={invoice.id}
                    className="flex flex-wrap items-center justify-between gap-3 py-3 first:pt-0 last:pb-0"
                  >
                    <div>
                      <p className="font-medium text-zinc-950 dark:text-white">
                        {invoice.label} — {invoice.amount}
                      </p>
                      <p className="text-sm text-zinc-500 dark:text-zinc-400">
                        {studentName(invoice.student_id)}
                        {invoice.due_date
                          ? ` · ${t.invoices.list.dueDate} : ${invoice.due_date}`
                          : ` · ${t.invoices.list.noDueDate}`}
                      </p>
                    </div>
                    <div className="flex items-center gap-2">
                      <span className={statusBadgeClass(invoice.status)}>
                        {invoiceStatuses[invoice.status] ?? invoice.status}
                      </span>
                      <Link
                        href={`?view=${invoice.id}`}
                        className="rounded-full border border-zinc-300 px-3 py-1 text-xs font-medium text-zinc-700 transition hover:border-emerald-500 hover:text-emerald-700 dark:border-zinc-700 dark:text-zinc-200"
                      >
                        {t.invoices.list.details}
                      </Link>
                    </div>
                  </li>
                ))}
              </ul>
            )}
          </section>
        </div>
      </div>
    </SchoolShell>
  )
}