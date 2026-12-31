import { assertActiveSchoolStaff } from '@/lib/server/admin'
import {
  buildInvoicesCsv,
  normalizeInvoiceExportFilter,
} from '@/lib/server/export'
import { createSupabaseServerClient } from '@/lib/server/ssr'

/**
 * GET /api/schools/[schoolId]/accounting/invoices/export?only=all|outstanding
 * — CSV download of the school's invoices / receivables (lot 24). Gated to
 * the school's direction and comptable (same roles as the payments export);
 * `only=outstanding` keeps invoices with a positive remaining balance
 * (unpaid + partial), `400` when the value is unknown. Invoices are read
 * with the user's session, so RLS applies too. A UTF-8 BOM is prepended so
 * Excel renders accents.
 *
 * Dynamic by construction: it reads the session cookie (no `dynamic` segment
 * config, which is incompatible with `cacheComponents`).
 */
export async function GET(
  request: Request,
  { params }: { params: Promise<{ schoolId: string }> },
) {
  const { schoolId } = await params

  const supabase = await createSupabaseServerClient()
  const {
    data: { user },
  } = await supabase.auth.getUser()
  if (!user) return new Response('Unauthorized', { status: 401 })

  try {
    await assertActiveSchoolStaff(user.id, schoolId, [
      'direction',
      'comptable',
    ])
  } catch {
    return new Response('Forbidden', { status: 403 })
  }

  const url = new URL(request.url)
  let only: 'all' | 'outstanding'
  let csv: string
  try {
    only = normalizeInvoiceExportFilter(url.searchParams.get('only'))
    csv = await buildInvoicesCsv(supabase, schoolId, { only })
  } catch (error) {
    if (error instanceof Error && error.message === 'invalid') {
      return new Response('Invalid filter', { status: 400 })
    }
    throw error
  }

  const date = new Date().toISOString().slice(0, 10)
  const prefix = only === 'outstanding' ? 'impayes' : 'factures'
  const filename = `${prefix}-${date}.csv`

  return new Response(`\uFEFF${csv}`, {
    headers: {
      'Content-Type': 'text/csv; charset=utf-8',
      'Content-Disposition': `attachment; filename="${filename}"`,
    },
  })
}
