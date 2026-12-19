import { createClient, type SupabaseClient } from '@supabase/supabase-js'
import type { Role } from '../roles'

let adminClient: SupabaseClient | null = null

function getAdmin(): SupabaseClient {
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

async function findUserByEmail(email: string): Promise<string | null> {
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

export async function inviteMember(
  callerId: string,
  schoolId: string,
  email: string,
  role: Role,
): Promise<{ userId: string }> {
  const admin = getAdmin()

  const { data: membership, error: membershipError } = await admin
    .from('memberships')
    .select('role')
    .eq('school_id', schoolId)
    .eq('user_id', callerId)
    .eq('role', 'direction')
    .maybeSingle()
  if (membershipError) throw membershipError
  if (!membership) throw new Error('forbidden')

  const { data: school, error: schoolError } = await admin
    .from('schools')
    .select('status')
    .eq('id', schoolId)
    .maybeSingle()
  if (schoolError) throw schoolError
  if (!school || school.status !== 'active') throw new Error('forbidden')

  const normalizedEmail = email.trim().toLowerCase()
  let userId = await findUserByEmail(normalizedEmail)

  if (!userId) {
    const { data, error } = await admin.auth.admin.inviteUserByEmail(
      normalizedEmail,
    )
    if (error) throw error
    userId = data.user?.id ?? null
    if (!userId) throw new Error('invitation_failed')
  }

  const { error: insertError } = await admin
    .from('memberships')
    .insert({ school_id: schoolId, user_id: userId, role })
  if (insertError) throw insertError

  return { userId }
}
