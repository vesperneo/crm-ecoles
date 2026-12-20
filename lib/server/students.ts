import type { EducationCycle } from '../levels'
import {
  assertActiveSchoolStaff,
  getAdmin,
  getOrInviteUser,
} from './admin'

export type { EducationCycle } from '../levels'

export type CreateStudentInput = {
  firstName: string
  lastName: string
  birthDate?: string | null
  cycle: EducationCycle
  level: string
  email?: string | null
}

export type CreatedStudent = {
  studentId: string
  userId: string | null
}

export type AddGuardianInput = {
  firstName: string
  lastName: string
  email: string
  phone?: string | null
  relationship: string
}

export type AddedGuardian = {
  guardianId: string
  userId: string
}

function clean(value: string | null | undefined): string {
  return (value ?? '').trim()
}

function parseCycle(value: string): EducationCycle {
  if (value === 'maternelle' || value === 'primaire' || value === 'college') {
    return value
  }
  throw new Error('invalid')
}

function parseBirthDate(value: string | null | undefined): string | null {
  if (value == null) return null
  const trimmed = value.trim()
  if (!trimmed) return null
  if (!/^\d{4}-\d{2}-\d{2}$/.test(trimmed)) throw new Error('invalid')
  const date = new Date(`${trimmed}T00:00:00Z`)
  if (
    Number.isNaN(date.getTime()) ||
    date.toISOString().slice(0, 10) !== trimmed
  ) {
    throw new Error('invalid')
  }
  return trimmed
}

function isEmail(value: string): boolean {
  return /^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(value)
}

export async function createStudent(
  callerId: string,
  schoolId: string,
  input: CreateStudentInput,
): Promise<CreatedStudent> {
  await assertActiveSchoolStaff(callerId, schoolId, [
    'direction',
    'secretariat',
  ])

  const firstName = clean(input.firstName)
  const lastName = clean(input.lastName)
  const level = clean(input.level)
  const cycle = parseCycle(input.cycle)
  const birthDate = parseBirthDate(input.birthDate)
  const email = clean(input.email).toLowerCase()

  if (!firstName || !lastName || !level) throw new Error('invalid')

  const admin = getAdmin()
  let userId: string | null = null

  if (cycle === 'college') {
    if (!email) throw new Error('email_required')
    if (!isEmail(email)) throw new Error('invalid')
    userId = await getOrInviteUser(email)
    const { error: membershipError } = await admin.from('memberships').upsert(
      { school_id: schoolId, user_id: userId, role: 'eleve' },
      {
        onConflict: 'school_id,user_id,role',
        ignoreDuplicates: true,
      },
    )
    if (membershipError) throw membershipError
  } else if (email) {
    throw new Error('account_forbidden_for_primaire')
  }

  const { data, error } = await admin
    .from('students')
    .insert({
      school_id: schoolId,
      first_name: firstName,
      last_name: lastName,
      birth_date: birthDate,
      cycle,
      level,
      user_id: userId,
    })
    .select('id')
    .single()
  if (error) throw error

  return { studentId: data.id as string, userId }
}

export async function addGuardian(
  callerId: string,
  schoolId: string,
  studentId: string,
  input: AddGuardianInput,
): Promise<AddedGuardian> {
  await assertActiveSchoolStaff(callerId, schoolId, [
    'direction',
    'secretariat',
  ])

  const firstName = clean(input.firstName)
  const lastName = clean(input.lastName)
  const email = clean(input.email).toLowerCase()
  const phone = clean(input.phone) || null
  const relationship = clean(input.relationship)

  if (!firstName || !lastName || !relationship) throw new Error('invalid')
  if (!email) throw new Error('email_required')
  if (!isEmail(email)) throw new Error('invalid')

  const admin = getAdmin()
  const { data: student, error: studentError } = await admin
    .from('students')
    .select('id')
    .eq('id', studentId)
    .eq('school_id', schoolId)
    .maybeSingle()
  if (studentError) throw studentError
  if (!student) throw new Error('student_not_found')

  const userId = await getOrInviteUser(email)

  const { error: membershipError } = await admin.from('memberships').upsert(
    { school_id: schoolId, user_id: userId, role: 'parent' },
    {
      onConflict: 'school_id,user_id,role',
      ignoreDuplicates: true,
    },
  )
  if (membershipError) throw membershipError

  const { data: existing, error: existingError } = await admin
    .from('guardians')
    .select('id')
    .eq('school_id', schoolId)
    .eq('user_id', userId)
    .maybeSingle()
  if (existingError) throw existingError

  let guardianId: string

  if (existing) {
    guardianId = existing.id as string
    const { error: updateError } = await admin
      .from('guardians')
      .update({ first_name: firstName, last_name: lastName, email, phone })
      .eq('id', guardianId)
    if (updateError) throw updateError
  } else {
    const { data: inserted, error: insertError } = await admin
      .from('guardians')
      .insert({
        school_id: schoolId,
        user_id: userId,
        first_name: firstName,
        last_name: lastName,
        email,
        phone,
      })
      .select('id')
      .single()
    if (insertError) throw insertError
    guardianId = inserted.id as string
  }

  const { error: linkError } = await admin
    .from('student_guardians')
    .upsert(
      {
        student_id: studentId,
        guardian_id: guardianId,
        school_id: schoolId,
        relationship,
      },
      { onConflict: 'student_id,guardian_id', ignoreDuplicates: true },
    )
  if (linkError) throw linkError

  return { guardianId, userId }
}
