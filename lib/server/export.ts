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
function csvField(value: string | null | undefined): string {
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