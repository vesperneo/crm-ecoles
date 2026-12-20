import type { Role } from '../roles'
import {
  assertActiveSchoolStaff,
  getAdmin,
  getOrInviteUser,
} from './admin'

export async function inviteMember(
  callerId: string,
  schoolId: string,
  email: string,
  role: Role,
): Promise<{ userId: string }> {
  await assertActiveSchoolStaff(callerId, schoolId, ['direction'])

  const admin = getAdmin()
  const userId = await getOrInviteUser(email)

  const { error: insertError } = await admin
    .from('memberships')
    .insert({ school_id: schoolId, user_id: userId, role })
  if (insertError) throw insertError

  return { userId }
}

export async function removeMember(
  callerId: string,
  schoolId: string,
  membershipId: string,
): Promise<void> {
  await assertActiveSchoolStaff(callerId, schoolId, ['direction'])

  const admin = getAdmin()
  const { data: existing, error: selectError } = await admin
    .from('memberships')
    .select('id')
    .eq('id', membershipId)
    .eq('school_id', schoolId)
    .maybeSingle()
  if (selectError) throw selectError
  if (!existing) throw new Error('member_not_found')

  const { error } = await admin
    .from('memberships')
    .delete()
    .eq('id', membershipId)
    .eq('school_id', schoolId)
  if (error) {
    const message = error.message ?? ''
    if (message.includes('last_direction')) throw new Error('last_direction')
    throw error
  }
}
