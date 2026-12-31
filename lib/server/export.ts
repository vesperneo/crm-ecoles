import type { SupabaseClient } from '@supabase/supabase-js'
import { getAdmin } from './admin'

/**
 * CSV export of a school's students (lot 17) — the mirror of the CSV import
 * (`lib/import.ts`), so an exported file can be edited and re-imported.
 * Columns and delimiter match the import contract (`;`, auto-detected on
 * import). Emails are resolved per account (targeted `getUserById`), never by
 * listing every user of the project.
 */
export const EXPORT_STUDENT_COLUMNS = [
  'last_name',
  'first_name',
  'birth_date',
  'cycle',
  'level',
  'email',
] as const

export const CSV_DELIMITER = ';'

type ExportStudentRow = {
  first_name: string
  last_name: string
  birth_date: string | null
  cycle: string
  level: string
  user_id: string | null
}

/** RFC 4180 escaping: quote when the field holds the delimiter, a quote or a newline. */
export function csvField(value: string | null | undefined): string {
  const v = value ?? ''
  return /[",;\n\r]/.test(v) ? `"${v.replace(/"/g, '""')}"` : v
}

export async function buildStudentsCsv(
  supabase: SupabaseClient,
  schoolId: string,
): Promise<string> {
  const { data, error } = await supabase
    .from('students')
    .select('first_name, last_name, birth_date, cycle, level, user_id')
    .eq('school_id', schoolId)
    .order('last_name')
    .order('first_name')
  if (error) throw error

  const rows = (data ?? []) as unknown as ExportStudentRow[]

  // Resolve account emails for college students (targeted lookups).
  const admin = getAdmin()
  const emailByUser = new Map<string, string>()
  for (const row of rows) {
    if (!row.user_id || emailByUser.has(row.user_id)) continue
    const { data: fetched } = await admin.auth.admin.getUserById(row.user_id)
    if (fetched?.user?.email) emailByUser.set(row.user_id, fetched.user.email)
  }

  const lines = [EXPORT_STUDENT_COLUMNS.join(CSV_DELIMITER)]
  for (const row of rows) {
    lines.push(
      [
        csvField(row.last_name),
        csvField(row.first_name),
        csvField(row.birth_date),
        csvField(row.cycle),
        csvField(row.level),
        csvField(row.user_id ? emailByUser.get(row.user_id) ?? '' : ''),
      ].join(CSV_DELIMITER),
    )
  }
  return `${lines.join('\r\n')}\r\n`
}

export const EXPORT_PAYMENT_COLUMNS = [
  'receipt_no',
  'paid_on',
  'student_last_name',
  'student_first_name',
  'invoice_label',
  'amount',
  'method',
  'reference',
  'status',
  'voided_on',
  'void_reason',
] as const

type ExportPaymentRow = {
  invoice_id: string
  receipt_no: string
  paid_on: string
  amount: number | string
  method: string
  reference: string | null
  voided_at: string | null
  void_reason: string | null
}

export type AccountingExportRange = {
  /** Inclusive lower bound on `paid_on` (YYYY-MM-DD), optional. */
  from?: string | null
  /** Inclusive upper bound on `paid_on` (YYYY-MM-DD), optional. */
  to?: string | null
}

/** Rows per page — matches the hosted PostgREST response cap. */
const EXPORT_PAGE_SIZE = 1000

/**
 * Parses an optional YYYY-MM-DD export bound: blank → null, malformed
 * calendar date → `invalid`.
 */
export function parseAccountingDate(
  value: string | null | undefined,
): string | null {
  const trimmed = (value ?? '').trim()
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

function formatCsvAmount(value: number | string): string {
  const parsed = typeof value === 'number' ? value : Number(value)
  return Number.isFinite(parsed) ? parsed.toFixed(2) : ''
}

/**
 * CSV export of the school's payments journal (lot 23 — accounting export).
 *
 * One row per payment, ordered by payment date then receipt number. Voided
 * payments are kept (the journal is immutable) and flagged `voided` with the
 * cancellation date and reason; valid payments are `valid`. Amounts are plain
 * decimals with a dot (`500.00`) and methods keep their stored code (`cash`,
 * `check`, `transfer`). The optional inclusive `from`/`to` range filters on
 * `paid_on`.
 *
 * Reads run through the caller's client so RLS (direction/comptable) applies
 * on top of the route's own role check.
 */
export async function buildPaymentsCsv(
  supabase: SupabaseClient,
  schoolId: string,
  range: AccountingExportRange = {},
): Promise<string> {
  const from = parseAccountingDate(range.from)
  const to = parseAccountingDate(range.to)
  if (from && to && from > to) throw new Error('invalid')

  // PostgREST caps a single response (1000 rows on hosted Supabase), so
  // every read is paginated with a deterministic order to never truncate.
  const payments: ExportPaymentRow[] = []
  for (let offset = 0; ; offset += EXPORT_PAGE_SIZE) {
    let query = supabase
      .from('payments')
      .select(
        'invoice_id, receipt_no, paid_on, amount, method, reference, voided_at, void_reason',
      )
      .eq('school_id', schoolId)
    if (from) query = query.gte('paid_on', from)
    if (to) query = query.lte('paid_on', to)
    const { data, error } = await query
      .order('paid_on', { ascending: true })
      .order('receipt_no', { ascending: true })
      .range(offset, offset + EXPORT_PAGE_SIZE - 1)
    if (error) throw error
    const page = (data ?? []) as unknown as ExportPaymentRow[]
    payments.push(...page)
    if (page.length < EXPORT_PAGE_SIZE) break
  }

  const lines = [EXPORT_PAYMENT_COLUMNS.join(CSV_DELIMITER)]
  if (payments.length === 0) return `${lines.join('\r\n')}\r\n`

  const invoices: { id: string; student_id: string; label: string }[] = []
  for (let offset = 0; ; offset += EXPORT_PAGE_SIZE) {
    const { data, error } = await supabase
      .from('invoices')
      .select('id, student_id, label')
      .eq('school_id', schoolId)
      .order('id', { ascending: true })
      .range(offset, offset + EXPORT_PAGE_SIZE - 1)
    if (error) throw error
    const page = (data ?? []) as unknown as {
      id: string
      student_id: string
      label: string
    }[]
    invoices.push(...page)
    if (page.length < EXPORT_PAGE_SIZE) break
  }
  const invoiceById = new Map(invoices.map((row) => [row.id, row]))

  const students: {
    id: string
    first_name: string
    last_name: string
  }[] = []
  for (let offset = 0; ; offset += EXPORT_PAGE_SIZE) {
    const { data, error } = await supabase
      .from('students')
      .select('id, first_name, last_name')
      .eq('school_id', schoolId)
      .order('id', { ascending: true })
      .range(offset, offset + EXPORT_PAGE_SIZE - 1)
    if (error) throw error
    const page = (data ?? []) as unknown as {
      id: string
      first_name: string
      last_name: string
    }[]
    students.push(...page)
    if (page.length < EXPORT_PAGE_SIZE) break
  }
  const studentById = new Map(students.map((row) => [row.id, row]))

  for (const payment of payments) {
    const invoice = invoiceById.get(payment.invoice_id)
    const student = invoice ? studentById.get(invoice.student_id) : undefined
    const voided = payment.voided_at != null
    lines.push(
      [
        csvField(payment.receipt_no),
        csvField(payment.paid_on),
        csvField(student?.last_name),
        csvField(student?.first_name),
        csvField(invoice?.label),
        csvField(formatCsvAmount(payment.amount)),
        csvField(payment.method),
        csvField(payment.reference),
        csvField(voided ? 'voided' : 'valid'),
        csvField(voided ? payment.voided_at?.slice(0, 10) : ''),
        csvField(voided ? payment.void_reason : ''),
      ].join(CSV_DELIMITER),
    )
  }
  return `${lines.join('\r\n')}\r\n`
}