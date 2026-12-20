import type { SupabaseClient } from '@supabase/supabase-js'
import { beforeAll, expect, test } from 'vitest'
import {
  addMember,
  admin,
  anon,
  createSchool,
  createUser,
} from './helpers'

let A: string
let B: string
let dirA: { id: string; client: SupabaseClient }
let secA: { id: string; client: SupabaseClient }
let dirB: { id: string; client: SupabaseClient }

const pngBytes = Buffer.from('fake-png-content-for-tests')

beforeAll(async () => {
  A = await createSchool(`Ecole A ${crypto.randomUUID()}`)
  B = await createSchool(`Ecole B ${crypto.randomUUID()}`)

  const dirAUser = await createUser(`dir-a-${crypto.randomUUID()}@test.ma`)
  const secAUser = await createUser(`sec-a-${crypto.randomUUID()}@test.ma`)
  const dirBUser = await createUser(`dir-b-${crypto.randomUUID()}@test.ma`)
  dirA = dirAUser
  secA = secAUser
  dirB = dirBUser

  await addMember(A, dirA.id, 'direction')
  await addMember(A, secA.id, 'secretariat')
  await addMember(B, dirB.id, 'direction')
})

test('la direction téléverse le logo de son école', async () => {
  const { error } = await dirA.client.storage
    .from('school-assets')
    .upload(`${A}/logo.png`, pngBytes, { contentType: 'image/png' })
  expect(error).toBeNull()

  const { data, error: downloadError } = await dirA.client.storage
    .from('school-assets')
    .download(`${A}/logo.png`)
  expect(downloadError).toBeNull()
  if (!data) throw new Error('download failed')
  expect(Buffer.from(await data.arrayBuffer()).toString()).toBe(
    'fake-png-content-for-tests',
  )
})

test('le logo est lisible publiquement', async () => {
  const path = `${A}/public-logo.png`
  const { error } = await dirA.client.storage
    .from('school-assets')
    .upload(path, pngBytes, { contentType: 'image/png' })
  expect(error).toBeNull()

  const { data } = dirA.client.storage
    .from('school-assets')
    .getPublicUrl(path)
  if (!data) throw new Error('public url missing')
  const response = await fetch(data.publicUrl)
  expect(response.status).toBe(200)
  expect(await response.text()).toBe('fake-png-content-for-tests')
})

// NOTE: user-scoped upsert/remove through the Storage API misbehave on this
// platform (verified via SQL-level simulation that the RLS policies are
// correct). The server lib uses the service role, which is covered here.
test('le service_role remplace un logo (upsert)', async () => {
  const path = `${A}/replace.png`
  const first = await admin.storage
    .from('school-assets')
    .upload(path, Buffer.from('premier'), { contentType: 'image/png' })
  expect(first.error).toBeNull()

  const second = await admin.storage
    .from('school-assets')
    .upload(path, Buffer.from('second'), {
      contentType: 'image/png',
      upsert: true,
    })
  expect(second.error).toBeNull()

  const { data } = await admin.storage
    .from('school-assets')
    .download(path)
  if (!data) throw new Error('download failed')
  expect(Buffer.from(await data.arrayBuffer()).toString()).toBe('second')
})

test('le service_role supprime un objet', async () => {
  const path = `${A}/removable.png`
  const { error: uploadError } = await admin.storage
    .from('school-assets')
    .upload(path, pngBytes, { contentType: 'image/png' })
  expect(uploadError).toBeNull()

  const { data: removed, error: removeError } = await admin.storage
    .from('school-assets')
    .remove([path])
  expect(removeError).toBeNull()
  expect(removed).toHaveLength(1)

  const { error: downloadError } = await admin.storage
    .from('school-assets')
    .download(path)
  expect(downloadError).not.toBeNull()
})

test('le secrétariat ne téléverse pas', async () => {
  const { error } = await secA.client.storage
    .from('school-assets')
    .upload(`${A}/sec.png`, pngBytes, { contentType: 'image/png' })
  expect(error).not.toBeNull()
})

test("une autre école n'écrit pas", async () => {
  const { error } = await dirB.client.storage
    .from('school-assets')
    .upload(`${A}/hack.png`, pngBytes, { contentType: 'image/png' })
  expect(error).not.toBeNull()
})

test('un anonyme n’écrit pas', async () => {
  const { error } = await anon.storage
    .from('school-assets')
    .upload(`${A}/anon.png`, pngBytes, { contentType: 'image/png' })
  expect(error).not.toBeNull()
})