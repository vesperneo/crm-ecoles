import type { SupabaseClient } from '@supabase/supabase-js'
import { beforeAll, expect, test } from 'vitest'
import {
  updateSchoolProfile,
  uploadSchoolLogo,
} from '../lib/server/school_settings'
import { addMember, admin, createSchool, createUser } from './helpers'

let A: string
let B: string
let dirA: { id: string; client: SupabaseClient }
let secA: { id: string; client: SupabaseClient }
let dirB: { id: string; client: SupabaseClient }

const pngBytes = new Uint8Array([137, 80, 78, 71, 1, 2, 3])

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
  const { logoUrl } = await uploadSchoolLogo(dirA.id, A, {
    bytes: pngBytes,
    contentType: 'image/png',
  })

  expect(logoUrl).toContain('/storage/v1/object/public/school-assets/')
  expect(logoUrl).toContain(`?v=`)

  const { data: school } = await admin
    .from('schools')
    .select('logo_url')
    .eq('id', A)
    .single()
  expect(school?.logo_url).toBe(logoUrl)

  const { data: object, error } = await admin.storage
    .from('school-assets')
    .download(`${A}/logo`)
  expect(error).toBeNull()
  if (!object) throw new Error('download failed')
  expect(new Uint8Array(await object.arrayBuffer())).toEqual(pngBytes)
})

test('le remplacement écrase l’ancien logo', async () => {
  const replacement = new Uint8Array([9, 9, 9, 9])
  await uploadSchoolLogo(dirA.id, A, {
    bytes: replacement,
    contentType: 'image/png',
  })

  // Downloads through the Storage API can serve a cached copy of a path
  // downloaded earlier; the public URL with a cache-buster reflects the
  // replacement (the same mechanism the stored `logo_url` uses).
  const { data: pub } = admin.storage
    .from('school-assets')
    .getPublicUrl(`${A}/logo`)
  const response = await fetch(`${pub.publicUrl}?v=${Date.now()}-test`)
  expect(response.status).toBe(200)
  expect(new Uint8Array(await response.arrayBuffer())).toEqual(replacement)

  const { data: school } = await admin
    .from('schools')
    .select('logo_url')
    .eq('id', A)
    .single()
  expect(school?.logo_url).toContain(`/storage/v1/object/public/school-assets/`)
})

test('le secrétariat ne téléverse pas', async () => {
  await expect(
    uploadSchoolLogo(secA.id, A, {
      bytes: pngBytes,
      contentType: 'image/png',
    }),
  ).rejects.toThrow('forbidden')
})

test("la direction d'une autre école ne gère pas", async () => {
  await expect(
    uploadSchoolLogo(dirB.id, A, {
      bytes: pngBytes,
      contentType: 'image/png',
    }),
  ).rejects.toThrow('forbidden')

  await expect(
    updateSchoolProfile(dirB.id, A, { name: 'Piratée' }),
  ).rejects.toThrow('forbidden')
})

test('le type de fichier invalide est refusé', async () => {
  await expect(
    uploadSchoolLogo(dirA.id, A, {
      bytes: pngBytes,
      contentType: 'application/pdf',
    }),
  ).rejects.toThrow('invalid_file')

  await expect(
    uploadSchoolLogo(dirA.id, A, {
      bytes: new Uint8Array(0),
      contentType: 'image/png',
    }),
  ).rejects.toThrow('invalid_file')
})

test('un fichier trop volumineux est refusé', async () => {
  await expect(
    uploadSchoolLogo(dirA.id, A, {
      bytes: new Uint8Array(1_000_001),
      contentType: 'image/png',
    }),
  ).rejects.toThrow('file_too_large')
})

test('le profil est mis à jour', async () => {
  await updateSchoolProfile(dirA.id, A, {
    name: 'Groupe Scolaire A',
    primaryColor: '#047857',
  })

  const { data } = await admin
    .from('schools')
    .select('name, primary_color')
    .eq('id', A)
    .single()
  expect(data).toEqual({ name: 'Groupe Scolaire A', primary_color: '#047857' })
})

test('la couleur vide réinitialise le choix', async () => {
  await updateSchoolProfile(dirA.id, A, { primaryColor: '' })

  const { data } = await admin
    .from('schools')
    .select('primary_color')
    .eq('id', A)
    .single()
  expect(data?.primary_color).toBeNull()
})

test('nom ou couleur invalides sont refusés', async () => {
  await expect(
    updateSchoolProfile(dirA.id, A, { name: '   ' }),
  ).rejects.toThrow('invalid')

  await expect(
    updateSchoolProfile(dirA.id, A, { primaryColor: '#GGG' }),
  ).rejects.toThrow('invalid')

  await expect(
    updateSchoolProfile(dirA.id, A, {}),
  ).rejects.toThrow('invalid')
})