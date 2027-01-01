import type { SupabaseClient } from '@supabase/supabase-js'
import { isUuid } from '../ids'
import { assertStudentInSchool, getAdmin } from './admin'
import { insertNotifications } from './notifications'

export const THREAD_SUBJECT_MAX = 200
export const MESSAGE_BODY_MAX = 2000

/** Lot 26 — pièces jointes de la messagerie. */
export const ATTACHMENT_BUCKET = 'message-attachments'
export const ATTACHMENT_MAX_SIZE = 5_000_000
export const ATTACHMENT_MAX_COUNT = 3
export const ATTACHMENT_FILE_NAME_MAX = 200
export const ATTACHMENT_MIME_TYPES = [
  'application/pdf',
  'image/png',
  'image/jpeg',
  'image/webp',
] as const
/** Image MIME types eligible for an inline thumbnail (lot 28). */
export const ATTACHMENT_IMAGE_MIME_TYPES = [
  'image/png',
  'image/jpeg',
  'image/webp',
] as const
export const ATTACHMENT_SIGNED_URL_TTL_SECONDS = 600

/**
 * True when [mimeType] is an allowed image that can be previewed inline
 * instead of only offered as a download link. Case-insensitive, tolerates
 * surrounding whitespace; PDFs and unknown values return false.
 */
export function isImageAttachment(
  mimeType: string | null | undefined,
): boolean {
  const mime = (mimeType ?? '').trim().toLowerCase()
  return (ATTACHMENT_IMAGE_MIME_TYPES as readonly string[]).includes(mime)
}

export type AttachmentInput = {
  fileName: string
  contentType: string
  bytes: Uint8Array
}

export type NormalizedAttachment = {
  fileName: string
  contentType: string
  bytes: Uint8Array
}

export type AttachmentLink = {
  id: string
  messageId: string
  fileName: string
  mimeType: string
  sizeBytes: number
  url: string
}

export type StartThreadInput = {
  studentId: string
  subject: string
  body?: string | null
  attachments?: AttachmentInput[]
}

export type SendMessageInput = {
  threadId: string
  body: string
  attachments?: AttachmentInput[]
}

/**
 * Keeps only the base name (no directory traversal), drops control
 * characters and bounds the length to 200 characters. Returns '' when nothing
 * usable remains.
 */
export function sanitizeAttachmentFileName(value: string): string {
  const base = (value ?? '').split(/[\\/]/).pop() ?? ''
  const cleaned = base.replace(/[\u0000-\u001f\u007f]/g, '').trim()
  if (!cleaned || cleaned === '.' || cleaned === '..') return ''
  return cleaned.slice(0, ATTACHMENT_FILE_NAME_MAX)
}

/**
 * Validates and normalizes attachment inputs before anything is stored:
 * at most 3 files, PDF/PNG/JPEG/WEBP only, non-empty, 5 MB max, usable file
 * name. Throws `too_many_attachments`, `invalid_attachment` or
 * `attachment_too_large`.
 */
export function validateAttachments(
  attachments: AttachmentInput[] | undefined,
): NormalizedAttachment[] {
  const list = attachments ?? []
  if (list.length > ATTACHMENT_MAX_COUNT) {
    throw new Error('too_many_attachments')
  }
  return list.map((attachment) => {
    const fileName = sanitizeAttachmentFileName(attachment.fileName)
    const contentType = (attachment.contentType ?? '').trim().toLowerCase()
    if (
      !fileName ||
      !(ATTACHMENT_MIME_TYPES as readonly string[]).includes(contentType) ||
      attachment.bytes.byteLength === 0
    ) {
      throw new Error('invalid_attachment')
    }
    if (attachment.bytes.byteLength > ATTACHMENT_MAX_SIZE) {
      throw new Error('attachment_too_large')
    }
    return {
      fileName,
      contentType,
      bytes: attachment.bytes,
    }
  })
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
  const attachments = validateAttachments(input.attachments)
  // Un message porteur de pièces jointes doit avoir un texte (la colonne
  // `messages.body` reste obligatoire).
  if (attachments.length > 0 && !body) throw new Error('invalid')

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
    const { data: message, error: messageError } = await admin
      .from('messages')
      .insert({
        school_id: schoolId,
        thread_id: threadId,
        sender_id: callerId,
        body,
      })
      .select('id')
      .single()
    if (messageError) {
      await admin.from('message_threads').delete().eq('id', threadId)
      throw messageError
    }
    const messageId = message.id as string
    try {
      await storeAttachments(
        admin,
        callerId,
        schoolId,
        threadId,
        messageId,
        attachments,
      )
    } catch (error) {
      // Roll back the opening message and the new thread (storage objects are
      // cleaned up inside storeAttachments).
      await admin.from('messages').delete().eq('id', messageId)
      await admin.from('message_threads').delete().eq('id', threadId)
      throw error
    }
    await notifyNewMessage(admin, callerId, schoolId, {
      threadId,
      messageId,
      studentId,
      subject,
      body,
      attachmentCount: attachments.length,
    })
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
  const attachments = validateAttachments(input.attachments)

  const admin = getAdmin()
  const { data: thread, error: threadError } = await admin
    .from('message_threads')
    .select('id, student_id, subject')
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
  const messageId = data.id as string

  try {
    await storeAttachments(
      admin,
      callerId,
      schoolId,
      threadId,
      messageId,
      attachments,
    )
  } catch (attachmentError) {
    // Roll back the message so a failed upload never leaves a bare message.
    await admin.from('messages').delete().eq('id', messageId)
    throw attachmentError
  }

  await notifyNewMessage(admin, callerId, schoolId, {
    threadId,
    messageId,
    studentId: thread.student_id as string,
    subject: thread.subject as string,
    body,
    attachmentCount: attachments.length,
  })

  return { id: messageId }
}

/**
 * Uploads the attachments of a message into the private bucket under
 * `{school_id}/{thread_id}/{attachment_id}` and records their metadata. On
 * failure, already-uploaded objects are removed before rethrowing (the caller
 * rolls back the message row).
 */
async function storeAttachments(
  admin: SupabaseClient,
  callerId: string,
  schoolId: string,
  threadId: string,
  messageId: string,
  attachments: NormalizedAttachment[],
): Promise<void> {
  if (attachments.length === 0) return

  const uploadedPaths: string[] = []
  try {
    for (const attachment of attachments) {
      const attachmentId = crypto.randomUUID()
      const path = `${schoolId}/${threadId}/${attachmentId}`
      const { error: uploadError } = await admin.storage
        .from(ATTACHMENT_BUCKET)
        .upload(path, attachment.bytes, {
          contentType: attachment.contentType,
          upsert: false,
        })
      if (uploadError) throw uploadError
      uploadedPaths.push(path)

      const { error: insertError } = await admin
        .from('message_attachments')
        .insert({
          id: attachmentId,
          school_id: schoolId,
          thread_id: threadId,
          message_id: messageId,
          file_name: attachment.fileName,
          mime_type: attachment.contentType,
          size_bytes: attachment.bytes.byteLength,
          storage_path: path,
          created_by: callerId,
        })
      if (insertError) throw insertError
    }
  } catch (error) {
    if (uploadedPaths.length > 0) {
      await admin.storage.from(ATTACHMENT_BUCKET).remove(uploadedPaths)
    }
    throw error
  }
}

type AttachmentMetadataRow = {
  id: string
  message_id: string
  file_name: string
  mime_type: string
  size_bytes: number
  storage_path: string
}

/**
 * Attachments of a thread with short-lived signed URLs, read through the
 * caller's own session client (RLS: participants only). Signed URLs are
 * minted with the service role only for paths the session just returned, so
 * a non-participant never obtains a link. Best-effort: a storage signing
 * failure omits that link instead of breaking the thread page.
 */
export async function listThreadAttachmentLinks(
  supabase: SupabaseClient,
  threadId: string,
): Promise<AttachmentLink[]> {
  const id = (threadId ?? '').trim()
  if (!isUuid(id)) return []
  const { data, error } = await supabase
    .from('message_attachments')
    .select('id, message_id, file_name, mime_type, size_bytes, storage_path')
    .eq('thread_id', id)
    .order('created_at', { ascending: true })
  if (error) throw error
  const rows = (data ?? []) as AttachmentMetadataRow[]
  if (rows.length === 0) return []

  const admin = getAdmin()
  const { data: signed, error: signedError } = await admin.storage
    .from(ATTACHMENT_BUCKET)
    .createSignedUrls(
      rows.map((row) => row.storage_path),
      ATTACHMENT_SIGNED_URL_TTL_SECONDS,
    )
  if (signedError) throw signedError
  const urlsByPath = new Map<string, string>()
  for (const item of signed ?? []) {
    if (item.path && item.signedUrl) urlsByPath.set(item.path, item.signedUrl)
  }

  const links: AttachmentLink[] = []
  for (const row of rows) {
    const url = urlsByPath.get(row.storage_path)
    if (!url) continue
    links.push({
      id: row.id,
      messageId: row.message_id,
      fileName: row.file_name,
      mimeType: row.mime_type,
      sizeBytes: row.size_bytes,
      url,
    })
  }
  return links
}

/**
 * True when [threadId] is readable in [schoolId] through the caller's own
 * session client (RLS: thread participants only). Lot 25: gates the
 * notification → conversation link so a stale notification of a thread the
 * user can no longer see falls back to the notification list. Invalid ids
 * return false without querying.
 */
export async function canReadThread(
  supabase: SupabaseClient,
  schoolId: string,
  threadId: string,
): Promise<boolean> {
  const id = (threadId ?? '').trim()
  if (!isUuid(id)) return false
  const { data, error } = await supabase
    .from('message_threads')
    .select('id')
    .eq('school_id', schoolId)
    .eq('id', id)
    .maybeSingle()
  if (error) throw error
  return data !== null
}

type ClassTeacherRow = {
  class_id: string
  academic_year_id: string
  teacher_user_id: string
}

type StudentNameRow = { first_name: string; last_name: string }

type NotificationPayloadRow = {
  user_id: string
  payload: { thread_id?: string } | null
}

/**
 * Users allowed to read a thread about the student, mirroring the DB
 * `is_thread_participant` rules (lot 22): direction/secretariat of the
 * school, account-linked guardians of the student, and teachers assigned to
 * one of the student's classes for the matching academic year. The sender is
 * excluded so nobody is notified of their own message.
 */
async function listThreadRecipients(
  admin: SupabaseClient,
  callerId: string,
  schoolId: string,
  studentId: string,
): Promise<string[]> {
  const recipients = new Set<string>()

  const { data: staff, error: staffError } = await admin
    .from('memberships')
    .select('user_id')
    .eq('school_id', schoolId)
    .in('role', ['direction', 'secretariat'])
  if (staffError) throw staffError
  for (const row of (staff ?? []) as { user_id: string }[]) {
    recipients.add(row.user_id)
  }

  const { data: links, error: linksError } = await admin
    .from('student_guardians')
    .select('guardians(user_id)')
    .eq('school_id', schoolId)
    .eq('student_id', studentId)
  if (linksError) throw linksError
  for (const link of (links ?? []) as GuardianLinkRow[]) {
    const guardian = Array.isArray(link.guardians)
      ? link.guardians[0]
      : link.guardians
    if (guardian?.user_id) recipients.add(guardian.user_id)
  }

  const { data: enrollments, error: enrollmentsError } = await admin
    .from('enrollments')
    .select('class_id, academic_year_id')
    .eq('school_id', schoolId)
    .eq('student_id', studentId)
  if (enrollmentsError) throw enrollmentsError
  const enrollmentRows = (enrollments ?? []) as EnrollmentRow[]
  if (enrollmentRows.length > 0) {
    const { data: assignments, error: assignmentsError } = await admin
      .from('class_teachers')
      .select('class_id, academic_year_id, teacher_user_id')
      .eq('school_id', schoolId)
      .in(
        'class_id',
        enrollmentRows.map((row) => row.class_id),
      )
    if (assignmentsError) throw assignmentsError
    const enrolled = new Set(
      enrollmentRows.map((row) => `${row.class_id}:${row.academic_year_id}`),
    )
    for (const row of (assignments ?? []) as ClassTeacherRow[]) {
      if (enrolled.has(`${row.class_id}:${row.academic_year_id}`)) {
        recipients.add(row.teacher_user_id)
      }
    }
  }

  recipients.delete(callerId)
  return [...recipients]
}

function excerpt(value: string, max: number): string {
  const flat = value.replace(/\s+/g, ' ').trim()
  if (flat.length <= max) return flat
  return `${flat.slice(0, max - 1).trimEnd()}…`
}

/**
 * Body of a `message_received` notification: `Subject : excerpt`, plus an
 * attachment marker when the message carries files (lot 27). Bounded to 200
 * characters.
 */
export function messageNotificationBody(
  subject: string,
  body: string,
  attachmentCount = 0,
): string {
  const base = `${subject} : ${excerpt(body, 160)}`
  if (attachmentCount <= 0) return base.slice(0, 200)
  const suffix =
    attachmentCount === 1
      ? ' · 1 pièce jointe'
      : ` · ${attachmentCount} pièces jointes`
  return `${base.slice(0, Math.max(0, 200 - suffix.length)).trimEnd()}${suffix}`
}

/**
 * Best-effort trigger (lot 22d): notifies the other thread participants
 * in-app (and pushes through the lot 18 transport inside
 * `insertNotifications`) when a message is posted. The message is already
 * committed — failures are swallowed and never roll back the send.
 *
 * Deduplication: a recipient who still has an unread `message_received`
 * notification for this thread is skipped, so a burst of messages produces a
 * single notification. Once read, the next message notifies again.
 */
async function notifyNewMessage(
  admin: SupabaseClient,
  callerId: string,
  schoolId: string,
  input: {
    threadId: string
    messageId: string
    studentId: string
    subject: string
    body: string
    attachmentCount: number
  },
): Promise<void> {
  try {
    const recipients = await listThreadRecipients(
      admin,
      callerId,
      schoolId,
      input.studentId,
    )
    if (recipients.length === 0) return

    const { data: unread, error: unreadError } = await admin
      .from('notifications')
      .select('user_id, payload')
      .eq('school_id', schoolId)
      .eq('type', 'message_received')
      .is('read_at', null)
      .in('user_id', recipients)
    if (unreadError) throw unreadError
    const alreadyNotified = new Set(
      ((unread ?? []) as NotificationPayloadRow[])
        .filter((row) => row.payload?.thread_id === input.threadId)
        .map((row) => row.user_id),
    )
    const targets = recipients.filter((id) => !alreadyNotified.has(id))
    if (targets.length === 0) return

    const { data: student, error: studentError } = await admin
      .from('students')
      .select('first_name, last_name')
      .eq('id', input.studentId)
      .eq('school_id', schoolId)
      .maybeSingle()
    if (studentError) throw studentError
    const studentRow = student as StudentNameRow | null
    const name = studentRow
      ? `${studentRow.last_name} ${studentRow.first_name}`.trim()
      : input.studentId
    const title = `Nouveau message — ${name}`.slice(0, 200)

    await insertNotifications(
      targets.map((userId) => ({
        schoolId,
        userId,
        type: 'message_received' as const,
        title,
        body: messageNotificationBody(
          input.subject,
          input.body,
          input.attachmentCount,
        ),
        payload: {
          thread_id: input.threadId,
          message_id: input.messageId,
          student_id: input.studentId,
        },
        createdBy: callerId,
      })),
    )
  } catch {
    // Best-effort: the message stays posted, the notification is lost.
  }
}
