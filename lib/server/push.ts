import type { SupabaseClient } from '@supabase/supabase-js'
import { getAdmin } from './admin'

export type PushPlatform = 'android' | 'ios' | 'web'

const PLATFORMS: readonly string[] = ['android', 'ios', 'web']

export type PushPayload = {
  title: string
  body?: string | null
  data?: Record<string, string>
}

/** A transport that delivers a payload to a set of device tokens. */
export interface PushSender {
  send(tokens: string[], payload: PushPayload): Promise<void>
}

/**
 * DEV MOCK — clearly marked. Does NOT deliver anything: it logs the intent.
 * Used until real Firebase credentials are configured (see the go-live steps
 * in docs/superpowers/plans/2026-12-28-lot18-push-fcm-socke.md). Never ship a
 * real push through this class.
 */
export class DevPushSender implements PushSender {
  async send(tokens: string[], payload: PushPayload): Promise<void> {
    console.info(
      `[push:DEV-MOCK] no Firebase configured — would notify ${tokens.length} ` +
        `device(s): "${payload.title}"`,
    )
  }
}

/**
 * Returns the active push sender.
 *
 * TODO(go-live): when Firebase credentials are configured
 * (FIREBASE_PROJECT_ID / FIREBASE_CLIENT_EMAIL / FIREBASE_PRIVATE_KEY) and
 * `firebase-admin` is installed, return a real `FcmPushSender` here. Until
 * then — and only then — the clearly marked dev mock is returned, so nothing
 * is ever silently "sent" for real without a real provider.
 */
export function getPushSender(): PushSender {
  return new DevPushSender()
}

/**
 * Registers a device token for the signed-in user (idempotent).
 *
 * Plain INSERT (not upsert): on this hosted Supabase, `ON CONFLICT` trips the
 * device_tokens RLS `WITH CHECK` (same quirk as lot 15), so a duplicate token
 * surfaces as a unique violation (23505) which we treat as a no-op.
 */
export async function registerDeviceToken(
  supabase: SupabaseClient,
  input: { token: string; platform: string },
): Promise<void> {
  const {
    data: { user },
  } = await supabase.auth.getUser()
  if (!user) throw new Error('invalid')

  const token = (input.token ?? '').trim()
  if (!token || !PLATFORMS.includes(input.platform)) throw new Error('invalid')

  const { error } = await supabase.from('device_tokens').insert({
    user_id: user.id,
    platform: input.platform,
    token,
  })
  if (error) {
    if (error.code === '23505') return // déjà enregistré
    throw error
  }
}

/** Removes one of the signed-in user's device tokens. */
export async function removeDeviceToken(
  supabase: SupabaseClient,
  token: string,
): Promise<void> {
  const {
    data: { user },
  } = await supabase.auth.getUser()
  if (!user) throw new Error('invalid')

  const clean = (token ?? '').trim()
  if (!clean) throw new Error('invalid')

  const { error } = await supabase
    .from('device_tokens')
    .delete()
    .eq('user_id', user.id)
    .eq('token', clean)
  if (error) throw error
}

/** Device tokens per user (service role — server-side push only). */
export async function listDeviceTokensByUsers(
  userIds: string[],
): Promise<Map<string, string[]>> {
  const byUser = new Map<string, string[]>()
  if (userIds.length === 0) return byUser

  const admin = getAdmin()
  const { data, error } = await admin
    .from('device_tokens')
    .select('user_id, token')
    .in('user_id', userIds)
  if (error) throw error

  for (const row of (data ?? []) as { user_id: string; token: string }[]) {
    const list = byUser.get(row.user_id) ?? []
    list.push(row.token)
    byUser.set(row.user_id, list)
  }
  return byUser
}

/**
 * Best-effort push of notification content to each recipient's devices.
 * Never throws: a push failure must not break the caller (notification
 * creation, broadcast, trigger). Inert in dev (no tokens + mock sender).
 */
export async function pushToUsers(
  notifications: { userId: string; title: string; body?: string | null }[],
): Promise<void> {
  try {
    const userIds = [...new Set(notifications.map((n) => n.userId))]
    if (userIds.length === 0) return

    const tokensByUser = await listDeviceTokensByUsers(userIds)
    const sender = getPushSender()
    for (const notification of notifications) {
      const tokens = tokensByUser.get(notification.userId)
      if (!tokens || tokens.length === 0) continue
      await sender.send(tokens, {
        title: notification.title,
        body: notification.body,
      })
    }
  } catch {
    // Best-effort: push is never critical to the caller.
  }
}