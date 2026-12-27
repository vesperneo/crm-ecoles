import type { SupabaseClient } from '@supabase/supabase-js'
import { beforeAll, expect, test } from 'vitest'
import {
  broadcastNotification,
  listMyNotifications,
  markAllNotificationsRead,
  markNotificationRead,
} from '../lib/server/notifications'
import { addMember, admin, createSchool, createUser } from './helpers'

type TestUser = { id: string; email: string; client: SupabaseClient }

let A: string
let dirA: TestUser
let secA: TestUser
let comptA: TestUser
let ensA: TestUser

beforeAll(async () => {
  A = await createSchool(`Ecole notif ${crypto.randomUUID()}`)
  dirA = await createUser(`dir-${crypto.randomUUID()}@test.ma`)
  secA = await createUser(`sec-${crypto.randomUUID()}@test.ma`)
  comptA = await createUser(`compt-${crypto.randomUUID()}@test.ma`)
  ensA = await createUser(`ens-${crypto.randomUUID()}@test.ma`)
  await addMember(A, dirA.id, 'direction')
  await addMember(A, secA.id, 'secretariat')
  await addMember(A, comptA.id, 'comptable')
  await addMember(A, ensA.id, 'enseignant')
})

test('la direction diffuse une annonce à tout le personnel', async () => {
  const { sent } = await broadcastNotification(dirA.id, A, {
    title: 'Réunion pédagogique',
    body: 'Salle des professeurs',
  })
  // Expéditrice exclue : secrétariat + comptable + enseignant.
  expect(sent).toBe(3)

  const { data } = await admin
    .from('notifications')
    .select('user_id, title, body, type')
    .eq('school_id', A)
    .eq('title', 'Réunion pédagogique')
  expect(data?.length).toBe(3)
  expect(data?.map((row) => row.user_id).sort()).toEqual(
    [secA.id, comptA.id, ensA.id].sort(),
  )
  expect(data?.every((row) => row.type === 'announcement')).toBe(true)
  expect(data?.every((row) => row.body === 'Salle des professeurs')).toBe(
    true,
  )
})

test('diffusion ciblée sur un rôle', async () => {
  const { sent } = await broadcastNotification(secA.id, A, {
    title: 'Annonce secrétariat',
    target: 'enseignant',
  })
  expect(sent).toBe(1)

  const { data } = await admin
    .from('notifications')
    .select('user_id')
    .eq('school_id', A)
    .eq('title', 'Annonce secrétariat')
  expect(data?.map((row) => row.user_id)).toEqual([ensA.id])
})

test('seuls direction et secrétariat peuvent diffuser', async () => {
  await expect(
    broadcastNotification(comptA.id, A, { title: 'Coup de balai' }),
  ).rejects.toThrow('forbidden')
  await expect(
    broadcastNotification(ensA.id, A, { title: 'Coup de balai' }),
  ).rejects.toThrow('forbidden')
})

test('titre vide ou cible invalide refusés', async () => {
  await expect(
    broadcastNotification(dirA.id, A, { title: '   ' }),
  ).rejects.toThrow('invalid')
  await expect(
    broadcastNotification(dirA.id, A, { title: 'Cible', target: 'parent' }),
  ).rejects.toThrow('invalid')
})

test('un membre ne lit que ses propres notifications', async () => {
  const { data, error } = await secA.client
    .from('notifications')
    .select('user_id')
    .eq('school_id', A)
  expect(error).toBeNull()
  expect(data?.length).toBeGreaterThan(0)
  expect(data?.every((row) => row.user_id === secA.id)).toBe(true)
})

test('un membre ne peut pas insérer directement', async () => {
  const { error } = await secA.client.from('notifications').insert({
    school_id: A,
    user_id: secA.id,
    type: 'announcement',
    title: 'Injection',
  })
  expect(error).not.toBeNull()
})

test('contenu immuable : seul read_at évolue', async () => {
  await broadcastNotification(dirA.id, A, { title: 'Immuable test' })

  const { data: rows } = await admin
    .from('notifications')
    .select('id')
    .eq('school_id', A)
    .eq('user_id', secA.id)
    .eq('title', 'Immuable test')
  const id = rows?.[0]?.id as string
  expect(id).toBeTruthy()

  // Marquer sa propre notification comme lue : accepté.
  const { error: readError } = await secA.client
    .from('notifications')
    .update({ read_at: new Date().toISOString() })
    .eq('id', id)
  expect(readError).toBeNull()

  // Changer le titre : refusé par le trigger.
  const { error: titleError } = await secA.client
    .from('notifications')
    .update({ title: 'Modifié' })
    .eq('id', id)
  expect(titleError).not.toBeNull()
  expect(titleError?.message).toContain('notification_immutable')

  // RLS : pas d'erreur mais aucune ligne d'un autre membre modifiable.
  const { error: otherError } = await secA.client
    .from('notifications')
    .update({ read_at: new Date().toISOString() })
    .eq('school_id', A)
    .eq('user_id', comptA.id)
  expect(otherError).toBeNull()
  const { data: comptRows } = await admin
    .from('notifications')
    .select('read_at')
    .eq('school_id', A)
    .eq('user_id', comptA.id)
    .eq('title', 'Réunion pédagogique')
  expect(comptRows?.[0]?.read_at).toBeNull()
})

test('marquer lu : lib, idempotence et notification introuvable', async () => {
  await broadcastNotification(dirA.id, A, { title: 'Lu test' })

  const rows = await listMyNotifications(secA.id, A)
  const target = rows.find((row) => row.title === 'Lu test')
  expect(target).toBeDefined()
  expect(target?.readAt).toBeNull()

  await markNotificationRead(secA.id, A, target!.id)
  const after = await listMyNotifications(secA.id, A)
  expect(after.find((row) => row.id === target!.id)?.readAt).not.toBeNull()

  // Idempotent si déjà lue.
  await expect(
    markNotificationRead(secA.id, A, target!.id),
  ).resolves.not.toThrow()

  // Pas la sienne / inexistante.
  await expect(
    markNotificationRead(secA.id, A, crypto.randomUUID()),
  ).rejects.toThrow('notification_not_found')
})

test('marquer tout lu', async () => {
  await broadcastNotification(dirA.id, A, { title: 'Dernière annonce' })

  await markAllNotificationsRead(ensA.id, A)

  const { data } = await admin
    .from('notifications')
    .select('read_at')
    .eq('school_id', A)
    .eq('user_id', ensA.id)
  expect(data?.length).toBeGreaterThan(0)
  expect(data?.every((row) => row.read_at !== null)).toBe(true)
})