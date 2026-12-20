import { createClient, type SupabaseClient } from '@supabase/supabase-js'
import type { Role } from '../roles'

let adminClient: SupabaseClient | null = null

export function getAdmin(): SupabaseClient {
  if (adminClient) return adminClient

  const url = process.env.SUPABASE_URL
  const serviceRoleKey = process.env.SUPABASE_SERVICE_ROLE_KEY
  if (!url || !serviceRoleKey) {
    throw new Error('Configuration Supabase serveur manquante')
  }

  adminClient = createClient(url, serviceRoleKey, {
    auth: { autoRefreshToken: false, persistSession: false },
  })
  return adminClient
}

export async function findUserByEmail(email: string): Promise<string | null> {
  const admin = getAdmin()
  const target = email.trim().toLowerCase()
  let page: number | null = 1

  while (page) {
    const { data, error } = await admin.auth.admin.listUsers({
      page,
      perPage: 1000,
    })
    if (error) throw error

    const found = data.users.find(
      (user) => user.email?.toLowerCase() === target,
    )
    if (found) return found.id
    page = data.nextPage ?? null
  }

  return null
}

export async function getOrInviteUser(email: string): Promise<string> {
  const admin = getAdmin()
  const normalizedEmail = email.trim().toLowerCase()
  const existing = await findUserByEmail(normalizedEmail)
  if (existing) return existing

  const { data, error } = await admin.auth.admin.inviteUserByEmail(
    normalizedEmail,
  )
  if (error) throw error
  const userId = data.user?.id ?? null
  if (!userId) throw new Error('invitation_failed')
  return userId
}

export async function getUserEmails(
  userIds: string[],
): Promise<Map<string, string>> {
  const wanted = new Set(userIds)
  const emails = new Map<string, string>()
  if (wanted.size === 0) return emails

  const admin = getAdmin()
  let page: number | null = 1
  while (page) {
    const { data, error } = await admin.auth.admin.listUsers({
      page,
      perPage: 1000,
    })
    if (error) throw error

    for (const user of data.users) {
      if (user.email && wanted.has(user.id)) {
        emails.set(user.id, user.email)
      }
      if (emails.size === wanted.size) return emails
    }
    page = data.nextPage ?? null
  }

  return emails
}

export async function assertStudentInSchool(
  schoolId: string,
  studentId: string,
): Promise<void> {
  const admin = getAdmin()
  const { data, error } = await admin
    .from('students')
    .select('id')
    .eq('id', studentId)
    .eq('school_id', schoolId)
    .maybeSingle()
  if (error) throw error
  if (!data) throw new Error('student_not_found')
}

type MembershipSchoolRow = {
  role: Role
  schools: { status: string } | { status: string }[] | null
}

export async function assertActiveSchoolStaff(
  callerId: string,
  schoolId: string,
  roles: Role[],
): Promise<void> {
  const admin = getAdmin()
  const { data, error } = await admin
    .from('memberships')
    .select('role, schools(status)')
    .eq('school_id', schoolId)
    .eq('user_id', callerId)
    .in('role', roles)
  if (error) throw error

  const active = ((data ?? []) as unknown as MembershipSchoolRow[]).some(
    (row) => {
      const school = Array.isArray(row.schools) ? row.schools[0] : row.schools
      return school?.status === 'active'
    },
  )
  if (!active) throw new Error('forbidden')
}
