import { assertActiveSchoolStaff } from '@/lib/server/admin'
import {
  buildPaymentsCsv,
  parseAccountingDate,
} from '@/lib/server/export'
import { createSupabaseServerClient } from '@/lib/server/ssr'

/**
 * GET /api/schools/[schoolId]/accounting/export?from=&to= — CSV download of
 * the school's payments journal (lot 23). Gated to the school's direction and
 * comptable (the roles that read and write payments); optional inclusive
 * `from`/`to` bounds on the payment date (YYYY-MM-DD), `400` when malformed
 * or inverted. Payments are read with the user's session, so RLS applies too.
 * A UTF-8 BOM is prepended so Excel renders accents.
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
  let from: string | null
  let to: string | null
  let csv: string
  try {
    from = parseAccountingDate(url.searchParams.get('from'))
    to = parseAccountingDate(url.searchParams.get('to'))
    if (from && to && from > to) throw new Error('invalid')
    csv = await buildPaymentsCsv(supabase, schoolId, { from, to })
  } catch (error) {
    if (error instanceof Error && error.message === 'invalid') {
      return new Response('Invalid date range', { status: 400 })
    }
    throw error
  }

  const date = new Date().toISOString().slice(0, 10)
  const rangeSuffix =
    from || to ? `-${from ?? 'debut'}-${to ?? 'fin'}` : ''
  const filename = `paiements-${date}${rangeSuffix}.csv`

  return new Response(`\uFEFF${csv}`, {
    headers: {
      'Content-Type': 'text/csv; charset=utf-8',
      'Content-Disposition': `attachment; filename="${filename}"`,
    },
  })
}
