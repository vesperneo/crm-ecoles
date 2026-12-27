import crypto from 'node:crypto'
import fs from 'node:fs/promises'
import path from 'node:path'
import { config as loadEnv } from 'dotenv'
import { createClient, type SupabaseClient } from '@supabase/supabase-js'

const projectRoot = path.resolve(__dirname, '..')

loadEnv({ path: path.join(projectRoot, '.env.local'), quiet: true })
loadEnv({ path: path.join(projectRoot, '.env.test'), quiet: true })

export const authDir = path.join(__dirname, '.auth')
export const storageStatePath = path.join(authDir, 'state.json')
export const fixturePath = path.join(authDir, 'fixture.json')

export type E2EFixture = {
  userId: string
  email: string
  password: string
  schoolId: string
  schoolName: string
}

export function createAdminClient(): SupabaseClient {
  const url = process.env.SUPABASE_URL ?? process.env.NEXT_PUBLIC_SUPABASE_URL
  const serviceKey = process.env.SUPABASE_SERVICE_ROLE_KEY
  if (!url) {
    throw new Error(
      'Variable manquante pour les tests e2e : SUPABASE_URL ou NEXT_PUBLIC_SUPABASE_URL',
    )
  }
  if (!serviceKey) {
    throw new Error(
      'Variable manquante pour les tests e2e : SUPABASE_SERVICE_ROLE_KEY',
    )
  }
  return createClient(url, serviceKey, {
    auth: { autoRefreshToken: false, persistSession: false },
  })
}

export async function createFixture(): Promise<E2EFixture> {
  const admin = createAdminClient()
  const id = crypto.randomUUID().slice(0, 8)
  const email = `e2e-${id}@example.test`
  const password = `Pw-${crypto.randomUUID()}`
  const schoolName = `École E2E ${id}`

  const { data: userData, error: userError } =
    await admin.auth.admin.createUser({
      email,
      password,
      email_confirm: true,
    })
  if (userError || !userData.user) {
    throw userError ?? new Error(`Utilisateur e2e non créé : ${email}`)
  }

  const fixture: E2EFixture = {
    userId: userData.user.id,
    email,
    password,
    schoolId: '',
    schoolName,
  }

  try {
    const { data: school, error: schoolError } = await admin
      .from('schools')
      .insert({ name: schoolName })
      .select('id')
      .single()
    if (schoolError || !school) {
      throw schoolError ?? new Error('École e2e non créée')
    }
    fixture.schoolId = school.id as string

    const { error: memberError } = await admin
      .from('memberships')
      .insert({
        school_id: fixture.schoolId,
        user_id: fixture.userId,
        role: 'direction',
      })
    if (memberError) throw memberError

    return fixture
  } catch (error) {
    await removeFixture(fixture)
    throw error
  }
}

export async function removeFixture(
  fixture: Pick<E2EFixture, 'userId' | 'schoolId'>,
): Promise<void> {
  const admin = createAdminClient()
  if (fixture.schoolId) {
    const { error } = await admin
      .from('schools')
      .delete()
      .eq('id', fixture.schoolId)
    if (error) console.warn(`Nettoyage école e2e : ${error.message}`)
  }
  if (fixture.userId) {
    const { error } = await admin.auth.admin.deleteUser(fixture.userId)
    if (error) console.warn(`Nettoyage utilisateur e2e : ${error.message}`)
  }
}

export async function writeFixture(fixture: E2EFixture): Promise<void> {
  await fs.mkdir(authDir, { recursive: true })
  await fs.writeFile(fixturePath, JSON.stringify(fixture, null, 2), 'utf-8')
}

export async function readFixture(): Promise<E2EFixture> {
  const raw = await fs.readFile(fixturePath, 'utf-8')
  return JSON.parse(raw) as E2EFixture
}

export async function clearStorageState(): Promise<void> {
  await fs.rm(storageStatePath, { force: true })
}

export async function fixtureExists(fixture: E2EFixture): Promise<boolean> {
  if (!fixture.userId || !fixture.schoolId || !fixture.email) return false
  const admin = createAdminClient()

  const { data: userData, error: userError } =
    await admin.auth.admin.getUserById(fixture.userId)
  if (userError || !userData.user || userData.user.email !== fixture.email) {
    return false
  }

  const { data: membership, error: membershipError } = await admin
    .from('memberships')
    .select('id')
    .eq('school_id', fixture.schoolId)
    .eq('user_id', fixture.userId)
    .eq('role', 'direction')
    .maybeSingle()
  return !membershipError && !!membership
}
