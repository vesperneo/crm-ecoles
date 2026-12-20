import { fileURLToPath } from 'node:url'
import { config } from 'dotenv'
import { createClient, type SupabaseClient } from '@supabase/supabase-js'
import type { Role } from '../lib/roles'

export type { Role }

config({ path: fileURLToPath(new URL('../.env.test', import.meta.url)) })

const url = process.env.SUPABASE_URL
const anonKey = process.env.SUPABASE_ANON_KEY
const serviceRoleKey = process.env.SUPABASE_SERVICE_ROLE_KEY

if (!url || !anonKey || !serviceRoleKey) {
  throw new Error(
    'Variables manquantes dans .env.test : SUPABASE_URL, SUPABASE_ANON_KEY, SUPABASE_SERVICE_ROLE_KEY',
  )
}

const supabaseUrl: string = url
const supabaseAnonKey: string = anonKey
const supabaseServiceRoleKey: string = serviceRoleKey

export const admin: SupabaseClient = createClient(
  supabaseUrl,
  supabaseServiceRoleKey,
  {
    auth: { autoRefreshToken: false, persistSession: false },
  },
)

export const anon: SupabaseClient = createClient(supabaseUrl, supabaseAnonKey, {
  auth: { autoRefreshToken: false, persistSession: false },
})

const RATE_LIMIT_RETRY_DELAYS_MS = [5_000, 15_000, 30_000]

function isRateLimitError(error: unknown): boolean {
  const message = error instanceof Error ? error.message : String(error ?? '')
  return message.toLowerCase().includes('rate limit')
}

async function retryOnRateLimit<T>(operation: () => Promise<T>): Promise<T> {
  for (let attempt = 0; ; attempt += 1) {
    try {
      return await operation()
    } catch (error) {
      if (
        !isRateLimitError(error) ||
        attempt >= RATE_LIMIT_RETRY_DELAYS_MS.length
      ) {
        throw error
      }
      await new Promise((resolve) =>
        setTimeout(resolve, RATE_LIMIT_RETRY_DELAYS_MS[attempt]),
      )
    }
  }
}

export async function createUser(
  email: string,
): Promise<{ id: string; email: string; client: SupabaseClient }> {
  const password = `Pw-${crypto.randomUUID()}`

  const { data, error } = await retryOnRateLimit(async () => {
    const result = await admin.auth.admin.createUser({
      email,
      password,
      email_confirm: true,
    })
    if (result.error && isRateLimitError(result.error)) throw result.error
    return result
  })
  if (error) throw error
  if (!data.user) throw new Error(`Utilisateur non créé : ${email}`)

  const client = createClient(supabaseUrl, supabaseAnonKey, {
    auth: { autoRefreshToken: false, persistSession: false },
  })
  const { error: signInError } = await retryOnRateLimit(() =>
    client.auth.signInWithPassword({ email, password }).then((result) => {
      if (result.error && isRateLimitError(result.error)) {
        throw result.error
      }
      return result
    }),
  )
  if (signInError) throw signInError

  return { id: data.user.id, email: data.user.email ?? email, client }
}

export async function createSchool(name: string): Promise<string> {
  const { data, error } = await admin
    .from('schools')
    .insert({ name })
    .select('id')
    .single()
  if (error) throw error
  return data.id as string
}

export async function addMember(
  schoolId: string,
  userId: string,
  role: Role,
): Promise<void> {
  const { error } = await admin
    .from('memberships')
    .insert({ school_id: schoolId, user_id: userId, role })
  if (error) throw error
}
