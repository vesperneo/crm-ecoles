import type { SupabaseClient } from '@supabase/supabase-js'
import { getOrInviteUser } from './admin'

/** Roles the platform admin (editor) may assign to a school's staff. */
const ASSIGNABLE_ROLES: readonly string[] = [
  'direction',
  'secretariat',
  'comptable',
  'enseignant',
]

function clean(value: string | null | undefined): string {
  return (value ?? '').trim()
}

function isEmail(value: string): boolean {
  return /^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(value)
}

/**
 * Assigns a staff role (direction first) to a school, on behalf of the
 * platform admin (editor) — lot 15, unblocks onboarding a school that has no
 * direction yet.
 *
 * Runs on the caller's **session client** (not service_role) so:
 * - the RLS policy `memberships_insert_platform_admin` enforces the right at
 *   the database level (defense in depth, on top of the app-level gate);
 * - the `memberships_audit` trigger attributes the actor (`auth.uid()`).
 *
 * The account is resolved/invited through `getOrInviteUser` (service_role,
 * auth.admin), mirroring `inviteMember`. Re-assigning an existing role is an
 * idempotent no-op (the unique violation 23505 is caught).
 */
export async function assignSchoolRole(
  supabase: SupabaseClient,
  schoolId: string,
  email: string,
  role: string,
): Promise<{ userId: string }> {
  const { data: isAdmin, error: adminError } = await supabase.rpc(
    'is_platform_admin',
  )
  if (adminError) throw adminError
  if (!isAdmin) throw new Error('forbidden')

  const cleanSchoolId = clean(schoolId)
  const cleanEmail = clean(email).toLowerCase()
  const cleanRole = clean(role)

  if (!cleanSchoolId || !isEmail(cleanEmail)) throw new Error('invalid')
  if (!ASSIGNABLE_ROLES.includes(cleanRole)) throw new Error('invalid')

  const userId = await getOrInviteUser(cleanEmail)

  // Plain INSERT, not upsert: on this hosted Supabase, `ON CONFLICT` (upsert)
  // makes the memberships RLS `WITH CHECK` fail even for a fresh row, while a
  // plain insert is correctly allowed by `memberships_insert_platform_admin`.
  // A re-assignment therefore surfaces as a unique violation (23505), which we
  // treat as an idempotent no-op.
  const { error } = await supabase.from('memberships').insert({
    school_id: cleanSchoolId,
    user_id: userId,
    role: cleanRole,
  })
  if (error) {
    if (error.code === '23505') return { userId }
    throw error
  }

  return { userId }
}

/**
 * Revokes a staff membership (lot 16) — complements `assignSchoolRole`.
 *
 * Runs on the caller's session client so the RLS policy
 * `memberships_delete_platform_admin` enforces the right at the database level
 * and the `memberships_audit` trigger attributes the actor. Restricted to staff
 * roles by the policy. The `protect_last_direction` trigger still guards the
 * last direction (error `last_direction`): an editor can never leave a school
 * without an admin. Changing a role = revoke + re-assign.
 */
export async function revokeSchoolRole(
  supabase: SupabaseClient,
  schoolId: string,
  membershipId: string,
): Promise<void> {
  const { data: isAdmin, error: adminError } = await supabase.rpc(
    'is_platform_admin',
  )
  if (adminError) throw adminError
  if (!isAdmin) throw new Error('forbidden')

  const cleanSchoolId = clean(schoolId)
  const cleanMembershipId = clean(membershipId)
  if (!cleanSchoolId || !cleanMembershipId) throw new Error('invalid')

  const { error } = await supabase
    .from('memberships')
    .delete()
    .eq('id', cleanMembershipId)
    .eq('school_id', cleanSchoolId)
  if (error) {
    const message = error.message ?? ''
    if (message.includes('last_direction')) throw new Error('last_direction')
    throw error
  }
}