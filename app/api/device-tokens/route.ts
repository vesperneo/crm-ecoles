import { registerDeviceToken, removeDeviceToken } from '@/lib/server/push'
import { createSupabaseServerClient } from '@/lib/server/ssr'

/**
 * POST /api/device-tokens — register the signed-in user's FCM device token.
 * Body: { token: string; platform: 'android' | 'ios' | 'web' }.
 * DELETE /api/device-tokens?token=… — remove one of the user's tokens.
 *
 * Session-gated (401 otherwise). Dynamic by construction (reads the cookie).
 * The mobile app calls these after obtaining an FCM token (lot 18 go-live).
 */
export async function POST(request: Request) {
  const supabase = await createSupabaseServerClient()
  const {
    data: { user },
  } = await supabase.auth.getUser()
  if (!user) return new Response('Unauthorized', { status: 401 })

  let body: { token?: string; platform?: string }
  try {
    body = await request.json()
  } catch {
    return new Response('Bad Request', { status: 400 })
  }

  try {
    await registerDeviceToken(supabase, {
      token: body.token ?? '',
      platform: body.platform ?? '',
    })
    return new Response(null, { status: 204 })
  } catch {
    return new Response('Bad Request', { status: 400 })
  }
}

export async function DELETE(request: Request) {
  const supabase = await createSupabaseServerClient()
  const {
    data: { user },
  } = await supabase.auth.getUser()
  if (!user) return new Response('Unauthorized', { status: 401 })

  const { searchParams } = new URL(request.url)
  try {
    await removeDeviceToken(supabase, searchParams.get('token') ?? '')
    return new Response(null, { status: 204 })
  } catch {
    return new Response('Bad Request', { status: 400 })
  }
}