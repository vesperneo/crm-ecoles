import { assertActiveSchoolStaff, getAdmin } from './admin'
import {
  createStudent,
  type CreatedStudent,
  type EducationCycle,
} from './students'

type LeadRow = {
  id: string
  school_id: string
  first_name: string
  last_name: string
  email: string
  desired_cycle: EducationCycle
  desired_level: string
  status: string
  student_id: string | null
}

export async function convertLead(
  callerId: string,
  leadId: string,
  input?: { birthDate?: string | null },
): Promise<CreatedStudent> {
  const admin = getAdmin()

  const { data: leadData, error: leadError } = await admin
    .from('leads')
    .select(
      'id, school_id, first_name, last_name, email, desired_cycle, desired_level, status, student_id',
    )
    .eq('id', leadId)
    .maybeSingle()
  if (leadError) throw leadError
  if (!leadData) throw new Error('lead_not_found')

  const lead = leadData as unknown as LeadRow
  await assertActiveSchoolStaff(callerId, lead.school_id, [
    'direction',
    'secretariat',
  ])

  if (lead.status === 'enrolled' && lead.student_id) {
    throw new Error('already_enrolled')
  }

  const created = await createStudent(callerId, lead.school_id, {
    firstName: lead.first_name,
    lastName: lead.last_name,
    birthDate: input?.birthDate ?? null,
    cycle: lead.desired_cycle,
    level: lead.desired_level,
    email: lead.desired_cycle === 'college' ? lead.email : null,
  })

  const { error: updateError } = await admin
    .from('leads')
    .update({ status: 'enrolled', student_id: created.studentId })
    .eq('id', lead.id)
    .eq('school_id', lead.school_id)
  if (updateError) throw updateError

  return created
}
