import type { SupabaseClient } from '@supabase/supabase-js'
import { beforeAll, expect, test } from 'vitest'
import { generateBulletin, validateBulletin } from '../lib/server/bulletins'
import { createInvoice } from '../lib/server/invoices'
import {
  broadcastNotification,
  listMyNotifications,
  markAllNotificationsRead,
  markNotificationRead,
  notificationThreadId,
  type NotificationRow,
} from '../lib/server/notifications'
import { recordPayment } from '../lib/server/payments'
import { addGuardian, createStudent } from '../lib/server/students'
import { addMember, admin, createSchool, createUser } from './helpers'

type TestUser = { id: string; email: string; client: SupabaseClient }

let A: string
let dirA: TestUser
let secA: TestUser
let comptA: TestUser
let ensA: TestUser
let parentA: TestUser
let studentTrigger: string
let studentNoGuard: string
let yearId: string
let invoiceId: string

beforeAll(async () => {
  A = await createSchool(`Ecole notif ${crypto.randomUUID()}`)
  dirA = await createUser(`dir-${crypto.randomUUID()}@test.ma`)
  secA = await createUser(`sec-${crypto.randomUUID()}@test.ma`)
  comptA = await createUser(`compt-${crypto.randomUUID()}@test.ma`)
  ensA = await createUser(`ens-${crypto.randomUUID()}@test.ma`)
  parentA = await createUser(`parent-${crypto.randomUUID()}@test.ma`)
  await addMember(A, dirA.id, 'direction')
  await addMember(A, secA.id, 'secretariat')
  await addMember(A, comptA.id, 'comptable')
  await addMember(A, ensA.id, 'enseignant')

  // Lot 13 : scénario déclencheurs (bulletin + paiement).
  studentTrigger = (
    await createStudent(dirA.id, A, {
      firstName: 'Adam',
      lastName: 'Trigger',
      cycle: 'primaire',
      level: 'CM1',
    })
  ).studentId
  studentNoGuard = (
    await createStudent(dirA.id, A, {
      firstName: 'Nour',
      lastName: 'SansTuteur',
      cycle: 'primaire',
      level: 'CM1',
    })
  ).studentId
  await addGuardian(dirA.id, A, studentTrigger, {
    firstName: 'Sara',
    lastName: 'Trigger',
    email: parentA.email,
    relationship: 'mother',
  })

  const { data: year } = await admin
    .from('academic_years')
    .insert({
      school_id: A,
      label: `2026-${crypto.randomUUID()}`,
      is_current: true,
    })
    .select('id')
    .single()
  yearId = year?.id as string

  invoiceId = (
    await createInvoice(comptA.id, A, {
      studentId: studentTrigger,
      label: 'Frais test',
      amount: '500.00',
    })
  ).invoiceId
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

// --- Lot 13 : déclencheurs automatiques ---

test('validation de bulletin : notification aux responsables', async () => {
  const { bulletinId } = await generateBulletin(dirA.id, A, {
    studentId: studentTrigger,
    academicYearId: yearId,
    term: 1,
  })
  await validateBulletin(dirA.id, A, bulletinId)

  const rows = await listMyNotifications(parentA.id, A)
  const notification = rows.find((row) => row.type === 'bulletin_validated')
  expect(notification).toBeDefined()
  expect(notification?.title).toBe('Bulletin validé — Trigger Adam')
  expect(notification?.payload).toMatchObject({
    bulletin_id: bulletinId,
    student_id: studentTrigger,
    academic_year_id: yearId,
    term: 1,
  })

  // Visible au parent via son propre client (RLS select own).
  const { data, error } = await parentA.client
    .from('notifications')
    .select('type')
    .eq('school_id', A)
  expect(error).toBeNull()
  expect(data?.some((row) => row.type === 'bulletin_validated')).toBe(true)

  // Revalider (idempotent) ne duplique pas la notification.
  await validateBulletin(dirA.id, A, bulletinId)
  const after = await listMyNotifications(parentA.id, A)
  expect(
    after.filter((row) => row.type === 'bulletin_validated').length,
  ).toBe(1)
})

test('élève sans responsable : validation sans erreur ni notification', async () => {
  const { bulletinId } = await generateBulletin(dirA.id, A, {
    studentId: studentNoGuard,
    academicYearId: yearId,
    term: 1,
  })
  await expect(
    validateBulletin(dirA.id, A, bulletinId),
  ).resolves.not.toThrow()

  const { count, error } = await admin
    .from('notifications')
    .select('id', { count: 'exact', head: true })
    .eq('school_id', A)
    .filter('payload->>student_id', 'eq', studentNoGuard)
  expect(error).toBeNull()
  expect(count).toBe(0)
})

test('paiement enregistré : notification direction, encaisseur exclu', async () => {
  await recordPayment(comptA.id, A, {
    invoiceId,
    amount: '500.00',
    method: 'cash',
    paidOn: '2026-10-01',
  })

  const dirRows = await listMyNotifications(dirA.id, A)
  const payment = dirRows.find((row) => row.type === 'payment_recorded')
  expect(payment).toBeDefined()
  expect(payment?.body).toContain('500,00 MAD')

  // Le secrétariat et l'enseignant ne sont pas des destinataires.
  const secRows = await listMyNotifications(secA.id, A)
  expect(secRows.some((row) => row.type === 'payment_recorded')).toBe(false)
  const ensRows = await listMyNotifications(ensA.id, A)
  expect(ensRows.some((row) => row.type === 'payment_recorded')).toBe(false)
})

// --- Lot 25 : lien notification → conversation ---

test('notificationThreadId : fil porté par une notification message_received valide seulement', () => {
  const thread = crypto.randomUUID()
  const base: NotificationRow = {
    id: 'n1',
    type: 'message_received',
    title: 'Nouveau message — A B',
    body: 'Objet : extrait',
    payload: { thread_id: thread, message_id: crypto.randomUUID() },
    readAt: null,
    createdAt: '2026-12-31T10:00:00Z',
  }

  expect(notificationThreadId(base)).toBe(thread)
  // Tolère les espaces autour de l'identifiant.
  expect(
    notificationThreadId({
      ...base,
      payload: { thread_id: `  ${thread}  ` },
    }),
  ).toBe(thread)
  // Sans fil, valeur non-UUID, type inattendu ou type différent : aucun lien.
  expect(notificationThreadId({ ...base, payload: {} })).toBeNull()
  expect(
    notificationThreadId({ ...base, payload: { thread_id: 'abc' } }),
  ).toBeNull()
  expect(
    notificationThreadId({ ...base, payload: { thread_id: 42 } }),
  ).toBeNull()
  expect(
    notificationThreadId({ ...base, payload: { thread_id: null } }),
  ).toBeNull()
  expect(
    notificationThreadId(
      { ...base, payload: { thread_id: `${thread};drop` } },
    ),
  ).toBeNull()
  expect(
    notificationThreadId({ ...base, type: 'announcement' }),
  ).toBeNull()
  expect(
    notificationThreadId({
      ...base,
      payload: null as unknown as Record<string, unknown>,
    }),
  ).toBeNull()
})