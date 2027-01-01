import { isUuid } from '../ids'
import type { Role } from '../roles'
import { assertActiveSchoolStaff, getAdmin } from './admin'
import { pushToUsers } from './push'

/**
 * Notification kinds. Lot 12: manual staff announcements; lot 13 adds the
 * automatic triggers (bulletin validated, payment recorded); lot 19 adds
 * absences; lot 22d adds new messages in a conversation thread.
 */
export const NOTIFICATION_TYPES = [
  'announcement',
  'bulletin_validated',
  'payment_recorded',
  'absence_recorded',
  'message_received',
] as const

export type NotificationType = (typeof NOTIFICATION_TYPES)[number]

export type NotificationRow = {
  id: string
  type: NotificationType
  title: string
  body: string | null
  payload: Record<string, unknown>
  readAt: string | null
  createdAt: string
}

type NotificationDbRow = {
  id: string
  type: string
  title: string
  body: string | null
  payload: Record<string, unknown> | null
  read_at: string | null
  created_at: string
}

/** Roles allowed to broadcast (direction + secretariat). */
const BROADCAST_ROLES: Role[] = ['direction', 'secretariat']

/** Roles that receive notifications (v1: staff only — parents get FCM push). */
const TARGET_ROLES: readonly string[] = [
  'direction',
  'secretariat',
  'comptable',
  'enseignant',
]

export type BroadcastInput = {
  title: string
  body?: string
  /** `'all'` (default) or a single target role. */
  target?: string
}

const MAX_TITLE_LENGTH = 200
const MAX_BODY_LENGTH = 2000

function clean(value: string | null | undefined): string {
  return (value ?? '').trim()
}

function toRow(row: NotificationDbRow): NotificationRow {
  return {
    id: row.id,
    type: row.type as NotificationType,
    title: row.title,
    body: row.body,
    payload: row.payload ?? {},
    readAt: row.read_at,
    createdAt: row.created_at,
  }
}

/**
 * Broadcasts an announcement to the school's staff members (direction,
 * secretariat, comptable, enseignant), optionally filtered to one role.
 * The caller never receives their own announcement; members holding
 * several staff roles receive a single copy.
 *
 * Insertion goes through the service role — `authenticated` has no INSERT
 * policy on `notifications` (RLS default deny).
 */
export async function broadcastNotification(
  callerId: string,
  schoolId: string,
  input: BroadcastInput,
): Promise<{ sent: number }> {
  await assertActiveSchoolStaff(callerId, schoolId, BROADCAST_ROLES)

  const title = clean(input.title)
  if (!title || title.length > MAX_TITLE_LENGTH) throw new Error('invalid')
  const body = clean(input.body)
  if (body.length > MAX_BODY_LENGTH) throw new Error('invalid')

  const target = clean(input.target) || 'all'
  if (target !== 'all' && !TARGET_ROLES.includes(target)) {
    throw new Error('invalid')
  }

  const admin = getAdmin()

  let query = admin
    .from('memberships')
    .select('user_id')
    .eq('school_id', schoolId)
    .neq('user_id', callerId)
    .in('role', [...TARGET_ROLES])
  if (target !== 'all') query = query.eq('role', target)

  const { data: members, error: membersError } = await query
  if (membersError) throw membersError

  // A member may hold several staff roles — one notification each.
  const userIds = [
    ...new Set((members ?? []).map((row) => row.user_id as string)),
  ]

  if (userIds.length === 0) return { sent: 0 }

  const { error: insertError } = await admin.from('notifications').insert(
    userIds.map((userId) => ({
      school_id: schoolId,
      user_id: userId,
      type: 'announcement',
      title,
      body: body || null,
      created_by: callerId,
    })),
  )
  if (insertError) throw insertError

  return { sent: userIds.length }
}

/**
 * Thread id carried by a `message_received` notification (lot 22d payload:
 * `{ thread_id, message_id, student_id }`), or null for every other type,
 * missing/invalid payload value. Lot 25: drives the "open conversation" link.
 */
export function notificationThreadId(
  notification: Pick<NotificationRow, 'type' | 'payload'>,
): string | null {
  if (notification.type !== 'message_received') return null
  const raw = notification.payload?.thread_id
  if (typeof raw !== 'string') return null
  const id = raw.trim()
  return isUuid(id) ? id : null
}

/** The caller's own notifications in the school, newest first. */
export async function listMyNotifications(
  callerId: string,
  schoolId: string,
  limit = 50,
): Promise<NotificationRow[]> {
  const admin = getAdmin()

  const { data, error } = await admin
    .from('notifications')
    .select('id, type, title, body, payload, read_at, created_at')
    .eq('school_id', schoolId)
    .eq('user_id', callerId)
    .order('created_at', { ascending: false })
    .limit(limit)
  if (error) throw error

  return ((data ?? []) as NotificationDbRow[]).map(toRow)
}

/**
 * Marks one of the caller's notifications as read. Idempotent when already
 * read; `notification_not_found` when the id is not theirs in the school.
 */
export async function markNotificationRead(
  callerId: string,
  schoolId: string,
  notificationId: string,
): Promise<void> {
  const id = clean(notificationId)
  if (!id) throw new Error('invalid')

  const admin = getAdmin()

  const { data: existing, error: selectError } = await admin
    .from('notifications')
    .select('id, read_at')
    .eq('id', id)
    .eq('school_id', schoolId)
    .eq('user_id', callerId)
    .maybeSingle()
  if (selectError) throw selectError
  if (!existing) throw new Error('notification_not_found')
  if (existing.read_at) return

  const { error } = await admin
    .from('notifications')
    .update({ read_at: new Date().toISOString() })
    .eq('id', id)
    .eq('school_id', schoolId)
    .eq('user_id', callerId)
  if (error) throw error
}

/** Marks every unread notification of the caller as read. */
export async function markAllNotificationsRead(
  callerId: string,
  schoolId: string,
): Promise<void> {
  const admin = getAdmin()

  const { error } = await admin
    .from('notifications')
    .update({ read_at: new Date().toISOString() })
    .eq('school_id', schoolId)
    .eq('user_id', callerId)
    .is('read_at', null)
  if (error) throw error
}

export type NotificationInsert = {
  schoolId: string
  userId: string
  type: NotificationType
  title: string
  body?: string | null
  payload?: Record<string, unknown>
  createdBy?: string | null
}

/**
 * Server-side notification creation (lot 13 automatic triggers).
 *
 * `authenticated` has no INSERT access on `notifications` (lot 12 RLS), so
 * triggers must go through the service role. Callers treat failures as
 * best-effort: a notification must never roll back the business action that
 * triggered it (bulletin validation, payment recording).
 */
export async function insertNotifications(
  rows: NotificationInsert[],
): Promise<number> {
  if (rows.length === 0) return 0

  const admin = getAdmin()
  const { error } = await admin.from('notifications').insert(
    rows.map((row) => ({
      school_id: row.schoolId,
      user_id: row.userId,
      type: row.type,
      title: row.title,
      body: row.body ?? null,
      payload: row.payload ?? {},
      created_by: row.createdBy ?? null,
    })),
  )
  if (error) throw error

  // Best-effort push (lot 18): inert in dev (mock sender, no tokens yet).
  // A push failure never breaks notification creation.
  await pushToUsers(
    rows.map((row) => ({
      userId: row.userId,
      title: row.title,
      body: row.body ?? null,
    })),
  )

  return rows.length
}