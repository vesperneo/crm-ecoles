import type { SupabaseClient } from '@supabase/supabase-js'
import { assertStudentInSchool, getAdmin } from './admin'

export const THREAD_SUBJECT_MAX = 200
export const MESSAGE_BODY_MAX = 2000

export type StartThreadInput = {
  studentId: string
  subject: string
  body?: string | null
}

export type SendMessageInput = {
  threadId: string
  body: string
}

function clean(value: string | null | undefined): string {
  return (value ?? '').trim()
}

type MembershipRoleRow = { role: string }
type GuardianLinkRow = {
  guardians: { user_id: string | null } | { user_id: string | null }[] | null
}
type EnrollmentRow = { class_id: string; academic_year_id: string }
type AssignmentRow = { class_id: string; academic_year_id: string }

async function staffRoles(
  admin: SupabaseClient,
  callerId: string,
  schoolId: string,
): Promise<Set<string>> {
  const { data, error } = await admin
    .from('memberships')
    .select('role')
    .eq('school_id', schoolId)
    .eq('user_id', callerId)
  if (error) throw error
  return new Set(
    ((data ?? []) as MembershipRoleRow[]).map((row) => row.role),
  )
}

async function isParentOfStudent(
  admin: SupabaseClient,
  callerId: string,
  schoolId: string,
  studentId: string,
): Promise<boolean> {
  const { data, error } = await admin
    .from('student_guardians')
    .select('guardians(user_id)')
    .eq('school_id', schoolId)
    .eq('student_id', studentId)
  if (error) throw error

  for (const link of (data ?? []) as GuardianLinkRow[]) {
    const guardian = Array.isArray(link.guardians)
      ? link.guardians[0]
      : link.guardians
    if (guardian?.user_id === callerId) return true
  }
  return false
}

async function isTeacherOfStudent(
  admin: SupabaseClient,
  callerId: string,
  schoolId: string,
  studentId: string,
): Promise<boolean> {
  const { data, error } = await admin
    .from('enrollments')
    .select('class_id, academic_year_id')
    .eq('school_id', schoolId)
    .eq('student_id', studentId)
  if (error) throw error
  const enrollments = (data ?? []) as EnrollmentRow[]
  if (enrollments.length === 0) return false

  const { data: assignmentData, error: assignmentError } = await admin
    .from('class_teachers')
    .select('class_id, academic_year_id')
    .eq('school_id', schoolId)
    .eq('teacher_user_id', callerId)
    .in(
      'class_id',
      enrollments.map((row) => row.class_id),
    )
  if (assignmentError) throw assignmentError

  const enrolled = new Set(
    enrollments.map((row) => `${row.class_id}:${row.academic_year_id}`),
  )
  return ((assignmentData ?? []) as AssignmentRow[]).some((row) =>
    enrolled.has(`${row.class_id}:${row.academic_year_id}`),
  )
}

/**
 * Mirrors the `is_thread_participant` / threads RLS rules server-side:
 * active school + (direction/secretariat of the school, parent of the
 * student, or teacher assigned to one of the student's classes). Direction
 * and secretariat get `student_not_found` for an out-of-school student;
 * everyone else gets `forbidden` (no existence leak).
 */
async function assertThreadAccess(
  admin: SupabaseClient,
  callerId: string,
  schoolId: string,
  studentId: string,
): Promise<void> {
  const { data: school, error: schoolError } = await admin
    .from('schools')
    .select('status')
    .eq('id', schoolId)
    .maybeSingle()
  if (schoolError) throw schoolError
  if (!school || (school as { status: string }).status !== 'active') {
    throw new Error('forbidden')
  }

  const roles = await staffRoles(admin, callerId, schoolId)
  if (roles.has('direction') || roles.has('secretariat')) {
    await assertStudentInSchool(schoolId, studentId)
    return
  }

  if (await isParentOfStudent(admin, callerId, schoolId, studentId)) return

  if (
    roles.has('enseignant') &&
    (await isTeacherOfStudent(admin, callerId, schoolId, studentId))
  ) {
    return
  }

  throw new Error('forbidden')
}

/**
 * Starts a message thread about a student (lot 22 — parent/teacher
 * messaging). Optionally posts the opening message. Gated to thread
 * participants (same rules as the RLS policies).
 */
export async function startThread(
  callerId: string,
  schoolId: string,
  input: StartThreadInput,
): Promise<{ id: string }> {
  const studentId = clean(input.studentId)
  const subject = clean(input.subject)
  const body = clean(input.body)
  if (!studentId) throw new Error('invalid')
  if (!subject || subject.length > THREAD_SUBJECT_MAX) {
    throw new Error('invalid')
  }
  if (body.length > MESSAGE_BODY_MAX) throw new Error('invalid')

  const admin = getAdmin()
  await assertThreadAccess(admin, callerId, schoolId, studentId)

  const { data: thread, error: threadError } = await admin
    .from('message_threads')
    .insert({
      school_id: schoolId,
      student_id: studentId,
      subject,
      created_by: callerId,
    })
    .select('id')
    .single()
  if (threadError) throw threadError
  const threadId = thread.id as string

  if (body) {
    const { error: messageError } = await admin.from('messages').insert({
      school_id: schoolId,
      thread_id: threadId,
      sender_id: callerId,
      body,
    })
    if (messageError) {
      await admin.from('message_threads').delete().eq('id', threadId)
      throw messageError
    }
  }

  return { id: threadId }
}

/**
 * Posts a message in an existing thread. The caller must be a participant of
 * the thread's student; `last_message_at` is bumped by the DB trigger.
 */
export async function sendMessage(
  callerId: string,
  schoolId: string,
  input: SendMessageInput,
): Promise<{ id: string }> {
  const threadId = clean(input.threadId)
  const body = clean(input.body)
  if (!threadId) throw new Error('invalid')
  if (!body || body.length > MESSAGE_BODY_MAX) throw new Error('invalid')

  const admin = getAdmin()
  const { data: thread, error: threadError } = await admin
    .from('message_threads')
    .select('id, student_id')
    .eq('id', threadId)
    .eq('school_id', schoolId)
    .maybeSingle()
  if (threadError) throw threadError
  if (!thread) throw new Error('thread_not_found')

  await assertThreadAccess(
    admin,
    callerId,
    schoolId,
    thread.student_id as string,
  )

  const { data, error } = await admin
    .from('messages')
    .insert({
      school_id: schoolId,
      thread_id: threadId,
      sender_id: callerId,
      body,
    })
    .select('id')
    .single()
  if (error) throw error

  return { id: data.id as string }
}
