import { expect, test } from 'vitest'
import { createUser } from './helpers'

test('un utilisateur de test se connecte', async () => {
  const u = await createUser(`a-${crypto.randomUUID()}@test.ma`)
  const { data } = await u.client.auth.getUser()
  expect(data.user?.id).toBe(u.id)
})
