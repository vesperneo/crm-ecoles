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
