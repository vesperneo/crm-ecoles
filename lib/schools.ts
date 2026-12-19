import type { SupabaseClient } from '@supabase/supabase-js'
import type { Role } from './roles'

export type Locale = 'fr' | 'ar'

export type SchoolSummary = {
  id: string
  name: string
  roles: Role[]
}

export function direction(locale: Locale): 'ltr' | 'rtl' {
  return locale === 'ar' ? 'rtl' : 'ltr'
}

type EmbeddedSchool = { id: string; name: string }

type MembershipRow = {
  school_id: string
  role: Role
  schools: EmbeddedSchool | EmbeddedSchool[] | null
}

export function pickEmbedded<T>(value: T | T[] | null): T | null {
  if (!value) return null
  if (Array.isArray(value)) return value[0] ?? null
  return value
}

function pickSchool(value: MembershipRow['schools']): EmbeddedSchool | null {
  return pickEmbedded(value)
}

export async function listMySchools(
  client: SupabaseClient,
): Promise<SchoolSummary[]> {
  const { data: userData, error: userError } = await client.auth.getUser()
  if (userError) throw userError
  if (!userData.user) return []

  const { data, error } = await client
    .from('memberships')
    .select('school_id, role, schools(id, name)')
    .eq('user_id', userData.user.id)
  if (error) throw error

  const bySchool = new Map<string, SchoolSummary>()

  for (const row of (data ?? []) as unknown as MembershipRow[]) {
    const school = pickSchool(row.schools)
    if (!school) continue

    const existing = bySchool.get(school.id)
    if (existing) {
      if (!existing.roles.includes(row.role)) existing.roles.push(row.role)
    } else {
      bySchool.set(school.id, {
        id: school.id,
        name: school.name,
        roles: [row.role],
      })
    }
  }

  return [...bySchool.values()].sort((a, b) => a.name.localeCompare(b.name))
}
