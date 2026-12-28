import { expect, test } from 'vitest'
import { registerDeviceToken, removeDeviceToken } from '../lib/server/push'
import { admin, createUser } from './helpers'

test('un utilisateur enregistre son token et le relit (RLS own)', async () => {
  const u = await createUser(`dev-${crypto.randomUUID()}@test.ma`)
  await registerDeviceToken(u.client, { token: 'tok-a', platform: 'android' })

  const { data } = await admin
    .from('device_tokens')
    .select('token, platform')
    .eq('user_id', u.id)
  expect(data?.length).toBe(1)
  expect(data?.[0]).toMatchObject({ token: 'tok-a', platform: 'android' })

  // Le propre utilisateur le voit via son client (RLS select own).
  const { data: own } = await u.client
    .from('device_tokens')
    .select('token')
    .eq('user_id', u.id)
  expect(own?.length).toBe(1)
})

test("isolement cross-user : on ne voit pas les tokens d'autrui", async () => {
  const a = await createUser(`dev-${crypto.randomUUID()}@test.ma`)
  const b = await createUser(`dev-${crypto.randomUUID()}@test.ma`)
  await registerDeviceToken(a.client, { token: 'tok-a', platform: 'android' })
  await registerDeviceToken(b.client, { token: 'tok-b', platform: 'ios' })

  const { data: bView } = await b.client.from('device_tokens').select('token')
  expect(bView?.length).toBe(1)
  expect(bView?.[0].token).toBe('tok-b')
})

test('enregistrement idempotent (même token → no-op, 1 ligne)', async () => {
  const u = await createUser(`dev-${crypto.randomUUID()}@test.ma`)
  await registerDeviceToken(u.client, { token: 'tok-dup', platform: 'web' })
  await expect(
    registerDeviceToken(u.client, { token: 'tok-dup', platform: 'web' }),
  ).resolves.not.toThrow()

  const { data } = await admin
    .from('device_tokens')
    .select('id')
    .eq('user_id', u.id)
    .eq('token', 'tok-dup')
  expect(data?.length).toBe(1)
})

test('plateforme invalide refusée', async () => {
  const u = await createUser(`dev-${crypto.randomUUID()}@test.ma`)
  await expect(
    registerDeviceToken(u.client, { token: 'tok', platform: 'blackberry' }),
  ).rejects.toThrow('invalid')
  await expect(
    registerDeviceToken(u.client, { token: '', platform: 'android' }),
  ).rejects.toThrow('invalid')
})

test('removeDeviceToken retire le token', async () => {
  const u = await createUser(`dev-${crypto.randomUUID()}@test.ma`)
  await registerDeviceToken(u.client, { token: 'tok-rm', platform: 'web' })
  await removeDeviceToken(u.client, 'tok-rm')

  const { data } = await admin
    .from('device_tokens')
    .select('id')
    .eq('user_id', u.id)
    .eq('token', 'tok-rm')
  expect(data?.length ?? 0).toBe(0)
})