import { assertActiveSchoolStaff } from '@/lib/server/admin'
import { buildStudentsCsv } from '@/lib/server/export'
import { createSupabaseServerClient } from '@/lib/server/ssr'

/**
 * GET /api/schools/[schoolId]/students/export — CSV download of a school's
 * students (lot 17). Gated to the school's direction/secretariat; the mirror
 * of the CSV import. A UTF-8 BOM is prepended so Excel renders accents.
 *
 * Dynamic by construction: it reads the session cookie (no `dynamic` segment
 * config, which is incompatible with `cacheComponents`).
 */
export async function GET(
  _request: Request,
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
      'secretariat',
    ])
  } catch {
    return new Response('Forbidden', { status: 403 })
  }

  const csv = await buildStudentsCsv(supabase, schoolId)
  const date = new Date().toISOString().slice(0, 10)

  return new Response(`\uFEFF${csv}`, {
    headers: {
      'Content-Type': 'text/csv; charset=utf-8',
      'Content-Disposition': `attachment; filename="eleves-${date}.csv"`,
    },
  })
}