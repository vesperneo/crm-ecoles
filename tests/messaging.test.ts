import type { SupabaseClient } from '@supabase/supabase-js'
import { beforeAll, expect, test } from 'vitest'
import {
  ATTACHMENT_BUCKET,
  ATTACHMENT_MAX_SIZE,
  canReadThread,
  isImageAttachment,
  listThreadAttachmentLinks,
  messageNotificationBody,
  sanitizeAttachmentFileName,
  sendMessage,
  startThread,
  validateAttachments,
} from '../lib/server/messaging'
import { addGuardian, createStudent } from '../lib/server/students'
import { addMember, admin, anon, createSchool, createUser } from './helpers'

type TestUser = { id: string; email: string; client: SupabaseClient }

let A: string
let B: string
let dirA: TestUser
let secA: TestUser
let teacherA: TestUser
let teacherA2: TestUser
let dirB: TestUser
let parentA: TestUser
let parentOther: TestUser
let studentA1: string
let studentA2: string
let studentB: string
let threadId: string

async function unreadFor(
  user: TestUser,
  schoolId: string,
  thread: string,
): Promise<number | undefined> {
  const { data, error } = await user.client.rpc('message_thread_unread', {
    p_school: schoolId,
  })
  expect(error).toBeNull()
  const rows = (data ?? []) as { thread_id: string; unread_count: number }[]
  return rows.find((row) => row.thread_id === thread)?.unread_count
}

type MessageNotification = {
  id: string
  user_id: string
  title: string
  body: string | null
  payload: { thread_id?: string; message_id?: string; student_id?: string }
  read_at: string | null
}

async function messageNotificationsFor(
  userId: string,
  schoolId: string,
  thread: string,
): Promise<MessageNotification[]> {
  const { data, error } = await admin
    .from('notifications')
    .select('id, user_id, title, body, payload, read_at')
    .eq('school_id', schoolId)
    .eq('user_id', userId)
    .eq('type', 'message_received')
  expect(error).toBeNull()
  return ((data ?? []) as MessageNotification[]).filter(
    (row) => row.payload?.thread_id === thread,
  )
}

async function insertClass(name: string): Promise<string> {
  const { data: year, error: yearError } = await admin
    .from('academic_years')
    .select('id')
    .eq('school_id', A)
    .limit(1)
    .single()
  if (yearError) throw yearError
  const { data, error } = await admin
    .from('classes')
    .insert({
      school_id: A,
      academic_year_id: year.id as string,
      name,
      cycle: 'primaire',
      level: 'CE1',
    })
    .select('id')
    .single()
  if (error) throw error
  return data.id as string
}

beforeAll(async () => {
  A = await createSchool(`Ecole A ${crypto.randomUUID()}`)
  B = await createSchool(`Ecole B ${crypto.randomUUID()}`)
  dirA = await createUser(`dir-a-${crypto.randomUUID()}@test.ma`)
  secA = await createUser(`sec-a-${crypto.randomUUID()}@test.ma`)
  teacherA = await createUser(`ens-a1-${crypto.randomUUID()}@test.ma`)
  teacherA2 = await createUser(`ens-a2-${crypto.randomUUID()}@test.ma`)
  dirB = await createUser(`dir-b-${crypto.randomUUID()}@test.ma`)
  parentA = await createUser(`parent-a-${crypto.randomUUID()}@test.ma`)
  parentOther = await createUser(`parent-o-${crypto.randomUUID()}@test.ma`)

  await addMember(A, dirA.id, 'direction')
  await addMember(A, secA.id, 'secretariat')
  await addMember(A, teacherA.id, 'enseignant')
  await addMember(A, teacherA2.id, 'enseignant')
  await addMember(B, dirB.id, 'direction')

  const { data: year, error: yearError } = await admin
    .from('academic_years')
    .insert({
      school_id: A,
      label: `2026-2027-${crypto.randomUUID()}`,
      starts_on: '2026-09-01',
      ends_on: '2027-06-30',
      is_current: true,
    })
    .select('id')
    .single()
  if (yearError) throw yearError
  const yearA = year.id as string

  const classA1 = await insertClass('CE1 A')
  const classA2 = await insertClass('CE1 B')

  studentA1 = (
    await createStudent(dirA.id, A, {
      firstName: 'Lina',
      lastName: 'A1',
      cycle: 'primaire',
      level: 'CE1',
    })
  ).studentId
  studentA2 = (
    await createStudent(dirA.id, A, {
      firstName: 'Adam',
      lastName: 'A2',
      cycle: 'primaire',
      level: 'CE1',
    })
  ).studentId
  studentB = (
    await createStudent(dirB.id, B, {
      firstName: 'Sara',
      lastName: 'B1',
      cycle: 'primaire',
      level: 'CE1',
    })
  ).studentId

  for (const [studentId, classId] of [
    [studentA1, classA1],
    [studentA2, classA2],
  ] as const) {
    const { error } = await admin.from('enrollments').insert({
      school_id: A,
      student_id: studentId,
      class_id: classId,
      academic_year_id: yearA,
    })
    if (error) throw error
  }

  for (const [classId, teacherId, subject] of [
    [classA1, teacherA.id, 'Lecture'],
    [classA2, teacherA2.id, 'Mathématiques'],
  ] as const) {
    const { error } = await admin.from('class_teachers').insert({
      school_id: A,
      class_id: classId,
      academic_year_id: yearA,
      teacher_user_id: teacherId,
      subject,
    })
    if (error) throw error
  }

  await addGuardian(dirA.id, A, studentA1, {
    firstName: 'Nadia',
    lastName: 'ParentA',
    email: parentA.email,
    relationship: 'mother',
  })
  await addGuardian(dirA.id, A, studentA2, {
    firstName: 'Karim',
    lastName: 'ParentOther',
    email: parentOther.email,
    relationship: 'father',
  })
})

test('un parent ouvre un fil avec message initial ; il est lisible par le participant enseignant', async () => {
  const result = await startThread(parentA.id, A, {
    studentId: studentA1,
    subject: 'Suivi de lecture',
    body: 'Bonjour, des difficultés en lecture cette semaine.',
  })
  threadId = result.id
  expect(threadId).toBeTruthy()

  const { data: thread } = await admin
    .from('message_threads')
    .select('school_id, student_id, subject, created_by, last_message_at')
    .eq('id', threadId)
    .maybeSingle()
  expect(thread).toMatchObject({
    school_id: A,
    student_id: studentA1,
    subject: 'Suivi de lecture',
    created_by: parentA.id,
  })
  expect(thread?.last_message_at).toBeTruthy()

  const { data: messages } = await admin
    .from('messages')
    .select('sender_id, body')
    .eq('thread_id', threadId)
  expect(messages).toEqual([
    {
      sender_id: parentA.id,
      body: 'Bonjour, des difficultés en lecture cette semaine.',
    },
  ])

  // Le parent, l'enseignant affecté à la classe, le secrétariat et la direction voient le fil.
  for (const viewer of [parentA, teacherA, secA, dirA]) {
    const { data, error } = await viewer.client
      .from('message_threads')
      .select('id')
      .eq('id', threadId)
    expect(error).toBeNull()
    expect(data).toEqual([{ id: threadId }])
  }

  const { data: teacherView } = await teacherA.client
    .from('messages')
    .select('id')
    .eq('thread_id', threadId)
  expect(teacherView?.length).toBe(1)
})

test('l’enseignant répond ; le parent lit les messages dans l’ordre et last_message_at est mis à jour', async () => {
  const { id } = await sendMessage(teacherA.id, A, {
    threadId,
    body: 'Merci, je vais proposer des exercices adaptés.',
  })
  expect(id).toBeTruthy()

  const { data: messages } = await parentA.client
    .from('messages')
    .select('id, sender_id, body')
    .eq('thread_id', threadId)
    .order('created_at', { ascending: true })
  expect(messages?.map((m) => m.body)).toEqual([
    'Bonjour, des difficultés en lecture cette semaine.',
    'Merci, je vais proposer des exercices adaptés.',
  ])
  expect(messages?.[1]?.sender_id).toBe(teacherA.id)

  const { data: thread } = await admin
    .from('message_threads')
    .select('last_message_at')
    .eq('id', threadId)
    .maybeSingle()
  const { data: lastMessage } = await admin
    .from('messages')
    .select('created_at')
    .eq('id', id)
    .maybeSingle()
  expect(thread?.last_message_at).toBe(lastMessage?.created_at)
})

test('le parent d’un autre élève et l’enseignant non affecté ne voient pas le fil', async () => {
  for (const outsider of [parentOther, teacherA2, dirB]) {
    const { data: threads } = await outsider.client
      .from('message_threads')
      .select('id')
      .eq('id', threadId)
    expect(threads ?? []).toEqual([])

    const { data: messages } = await outsider.client
      .from('messages')
      .select('id')
      .eq('thread_id', threadId)
    expect(messages ?? []).toEqual([])
  }
})

test('les non-participants ne peuvent pas ouvrir de fil ni envoyer de message', async () => {
  await expect(
    startThread(parentOther.id, A, {
      studentId: studentA1,
      subject: 'x',
    }),
  ).rejects.toThrow('forbidden')
  await expect(
    startThread(teacherA2.id, A, {
      studentId: studentA1,
      subject: 'x',
    }),
  ).rejects.toThrow('forbidden')
  await expect(
    startThread(dirB.id, A, {
      studentId: studentA1,
      subject: 'x',
    }),
  ).rejects.toThrow('forbidden')
  await expect(
    sendMessage(parentOther.id, A, { threadId, body: 'x' }),
  ).rejects.toThrow('forbidden')
  await expect(
    sendMessage(teacherA2.id, A, { threadId, body: 'x' }),
  ).rejects.toThrow('forbidden')
  await expect(
    sendMessage(dirB.id, A, { threadId, body: 'x' }),
  ).rejects.toThrow('forbidden')
})

test('la direction et le secrétariat peuvent répondre ; mauvais fil ou mauvaise école refusés', async () => {
  await sendMessage(dirA.id, A, { threadId, body: 'Bonjour, la direction suit le dossier.' })
  await sendMessage(secA.id, A, { threadId, body: 'Message du secrétariat.' })

  const { data: rows } = await admin
    .from('messages')
    .select('sender_id')
    .eq('thread_id', threadId)
  const senders = new Set((rows ?? []).map((row) => row.sender_id))
  expect(senders.has(dirA.id)).toBe(true)
  expect(senders.has(secA.id)).toBe(true)

  await expect(
    sendMessage(parentA.id, A, {
      threadId: crypto.randomUUID(),
      body: 'x',
    }),
  ).rejects.toThrow('thread_not_found')
  await expect(
    sendMessage(dirA.id, B, { threadId, body: 'x' }),
  ).rejects.toThrow('thread_not_found')
})

test('l’enseignant d’une autre classe peut ouvrir un fil pour SON élève mais pas pour l’autre', async () => {
  const { id } = await startThread(teacherA2.id, A, {
    studentId: studentA2,
    subject: 'Comportement en classe',
    body: 'Point sur la semaine.',
  })
  const { data } = await teacherA2.client
    .from('message_threads')
    .select('id')
    .eq('id', id)
  expect(data).toEqual([{ id }])

  await expect(
    startThread(teacherA2.id, A, { studentId: studentA1, subject: 'x' }),
  ).rejects.toThrow('forbidden')
})

test('validations : sujet, message, élève et école', async () => {
  await expect(
    startThread(parentA.id, A, { studentId: studentA1, subject: '   ' }),
  ).rejects.toThrow('invalid')
  await expect(
    startThread(parentA.id, A, {
      studentId: studentA1,
      subject: 'x'.repeat(201),
    }),
  ).rejects.toThrow('invalid')
  await expect(
    startThread(parentA.id, A, {
      studentId: studentA1,
      subject: 'ok',
      body: 'x'.repeat(2001),
    }),
  ).rejects.toThrow('invalid')
  await expect(
    sendMessage(parentA.id, A, { threadId, body: '   ' }),
  ).rejects.toThrow('invalid')
  await expect(
    sendMessage(parentA.id, A, { threadId, body: 'x'.repeat(2001) }),
  ).rejects.toThrow('invalid')
  await expect(
    startThread(dirA.id, A, { studentId: studentB, subject: 'x' }),
  ).rejects.toThrow('student_not_found')
})

test('RLS : un participant peut insérer directement ; usurpation d’identité et non-participants refusés', async () => {
  const { error: okError } = await parentA.client.from('messages').insert({
    school_id: A,
    thread_id: threadId,
    sender_id: parentA.id,
    body: 'Message via RLS.',
  })
  expect(okError).toBeNull()

  const { error: spoofError } = await parentA.client.from('messages').insert({
    school_id: A,
    thread_id: threadId,
    sender_id: parentOther.id,
    body: 'Usurpation.',
  })
  expect(spoofError).not.toBeNull()

  const { error: outsiderError } = await parentOther.client
    .from('messages')
    .insert({
      school_id: A,
      thread_id: threadId,
      sender_id: parentOther.id,
      body: 'Intrus.',
    })
  expect(outsiderError).not.toBeNull()

  const { error: outsiderThreadError } = await parentOther.client
    .from('message_threads')
    .insert({
      school_id: A,
      student_id: studentA1,
      subject: 'Intrus',
      created_by: parentOther.id,
    })
  expect(outsiderThreadError).not.toBeNull()

  const { error: teacherThreadError } = await teacherA.client
    .from('message_threads')
    .insert({
      school_id: A,
      student_id: studentA1,
      subject: 'Fil côté enseignant',
      created_by: teacherA.id,
    })
  expect(teacherThreadError).toBeNull()
})

test('les messages sont immuables pour les clients authentifiés', async () => {
  const { data: message } = await admin
    .from('messages')
    .select('id')
    .eq('thread_id', threadId)
    .limit(1)
    .single()

  const { error: updateError } = await parentA.client
    .from('messages')
    .update({ body: 'Modifié' })
    .eq('id', message?.id)
  expect(updateError).not.toBeNull()

  const { error: deleteError } = await parentA.client
    .from('messages')
    .delete()
    .eq('id', message?.id)
  expect(deleteError).not.toBeNull()
})

test("une école ne voit pas les fils ni les messages d'une autre", async () => {
  const { data: threads, error: threadsError } = await dirB.client
    .from('message_threads')
    .select('id')
  expect(threadsError).toBeNull()
  expect(threads ?? []).toEqual([])

  const { data: messages, error: messagesError } = await dirB.client
    .from('messages')
    .select('id')
  expect(messagesError).toBeNull()
  expect(messages ?? []).toEqual([])
})

test('libellés des expéditeurs : nom du parent, rôle du personnel, rien pour un intrus', async () => {
  const { id } = await startThread(parentA.id, A, {
    studentId: studentA1,
    subject: 'Libellés',
    body: 'Bonjour',
  })
  await sendMessage(teacherA.id, A, { threadId: id, body: 'Réponse' })
  await sendMessage(dirA.id, A, { threadId: id, body: 'Direction' })

  const { data, error } = await parentA.client.rpc(
    'message_thread_participants',
    { p_thread: id },
  )
  expect(error).toBeNull()
  const rows = (data ?? []) as {
    user_id: string
    member_role: string | null
    full_name: string | null
  }[]
  const byUser = new Map(rows.map((row) => [row.user_id, row]))
  expect(byUser.get(parentA.id)).toEqual({
    user_id: parentA.id,
    member_role: 'parent',
    full_name: 'Nadia ParentA',
  })
  expect(byUser.get(teacherA.id)).toEqual({
    user_id: teacherA.id,
    member_role: 'enseignant',
    full_name: null,
  })
  expect(byUser.get(dirA.id)).toEqual({
    user_id: dirA.id,
    member_role: 'direction',
    full_name: null,
  })

  for (const outsider of [parentOther, teacherA2, dirB]) {
    const { data: denied, error: deniedError } = await outsider.client.rpc(
      'message_thread_participants',
      { p_thread: id },
    )
    expect(deniedError).toBeNull()
    expect(denied ?? []).toEqual([])
  }
})

test('non lus : chaque participant voit ses propres compteurs, jamais ceux des autres', async () => {
  const { id } = await startThread(parentA.id, A, {
    studentId: studentA1,
    subject: 'Non lus',
    body: 'Question',
  })
  await sendMessage(parentA.id, A, { threadId: id, body: 'Relance' })

  // L'auteur des messages n'a rien de non lu.
  expect(await unreadFor(parentA, A, id)).toBe(0)
  // Les autres participants comptent les deux messages du parent.
  expect(await unreadFor(teacherA, A, id)).toBe(2)
  expect(await unreadFor(dirA, A, id)).toBe(2)
  expect(await unreadFor(secA, A, id)).toBe(2)

  // Non-participants : aucune ligne pour ce fil, aucune fuite inter-école.
  expect(await unreadFor(parentOther, A, id)).toBeUndefined()
  expect(await unreadFor(teacherA2, A, id)).toBeUndefined()
  expect(await unreadFor(dirB, A, id)).toBeUndefined()
  expect(await unreadFor(parentA, B, id)).toBeUndefined()
})

test('marquer lu : compteurs à zéro, réponses ultérieures non lues, accusé unique et idempotent', async () => {
  const { id } = await startThread(parentA.id, A, {
    studentId: studentA1,
    subject: 'Accusés',
    body: 'Bonjour',
  })
  expect(await unreadFor(teacherA, A, id)).toBe(1)
  expect(await unreadFor(dirA, A, id)).toBe(1)

  // L'enseignant lit : son compteur passe à zéro, ceux des autres ne bougent pas.
  const { error: firstRead } = await teacherA.client.rpc('mark_thread_read', {
    p_thread: id,
  })
  expect(firstRead).toBeNull()
  expect(await unreadFor(teacherA, A, id)).toBe(0)
  expect(await unreadFor(dirA, A, id)).toBe(1)

  // Idempotent : un seul accusé par fil et utilisateur.
  const { error: secondRead } = await teacherA.client.rpc(
    'mark_thread_read',
    { p_thread: id },
  )
  expect(secondRead).toBeNull()
  const { data: teacherReceipts, error: receiptsError } = await admin
    .from('message_reads')
    .select('user_id, school_id, last_read_at')
    .eq('thread_id', id)
  expect(receiptsError).toBeNull()
  expect(teacherReceipts).toHaveLength(1)
  expect(teacherReceipts?.[0]).toMatchObject({
    user_id: teacherA.id,
    school_id: A,
  })
  expect(teacherReceipts?.[0]?.last_read_at).toBeTruthy()

  // Réponse de l'enseignant : le parent la voit non lue, l'enseignant non.
  await sendMessage(teacherA.id, A, { threadId: id, body: 'Réponse' })
  expect(await unreadFor(teacherA, A, id)).toBe(0)
  expect(await unreadFor(parentA, A, id)).toBe(1)
  expect(await unreadFor(dirA, A, id)).toBe(2)

  // Le parent lit puis l'enseignant écrit encore : seul le nouveau message compte.
  const { error: parentRead } = await parentA.client.rpc('mark_thread_read', {
    p_thread: id,
  })
  expect(parentRead).toBeNull()
  expect(await unreadFor(parentA, A, id)).toBe(0)
  await sendMessage(teacherA.id, A, { threadId: id, body: 'Deuxième réponse' })
  expect(await unreadFor(parentA, A, id)).toBe(1)

  // Chacun ne lit que son propre accusé ; la direction n'a encore rien marqué.
  const { data: parentReceipts } = await parentA.client
    .from('message_reads')
    .select('user_id')
    .eq('thread_id', id)
  expect(parentReceipts).toEqual([{ user_id: parentA.id }])
  const { data: dirReceipts } = await dirA.client
    .from('message_reads')
    .select('user_id')
    .eq('thread_id', id)
  expect(dirReceipts ?? []).toEqual([])
})

test('marquer lu : non-participants et fils inconnus refusés, écriture directe interdite', async () => {
  const { id } = await startThread(parentA.id, A, {
    studentId: studentA1,
    subject: 'Accès accusés',
    body: 'Bonjour',
  })

  for (const outsider of [parentOther, teacherA2, dirB]) {
    const { error } = await outsider.client.rpc('mark_thread_read', {
      p_thread: id,
    })
    expect(error).not.toBeNull()
    expect(error?.message).toContain('thread_not_found')
  }
  const { error: unknownThread } = await parentA.client.rpc(
    'mark_thread_read',
    { p_thread: crypto.randomUUID() },
  )
  expect(unknownThread).not.toBeNull()
  expect(unknownThread?.message).toContain('thread_not_found')

  // Aucun accusé n'a été créé par ces tentatives.
  const { data: receipts } = await admin
    .from('message_reads')
    .select('user_id')
    .eq('thread_id', id)
  expect(receipts ?? []).toEqual([])

  // Le client ne peut ni insérer, ni modifier, ni supprimer un accusé.
  const { error: insertError } = await parentA.client
    .from('message_reads')
    .insert({
      thread_id: id,
      user_id: parentA.id,
      school_id: A,
      last_read_at: new Date().toISOString(),
    })
  expect(insertError).not.toBeNull()

  const { error: updateError } = await parentOther.client
    .from('message_reads')
    .update({ last_read_at: new Date().toISOString() })
    .eq('thread_id', id)
  expect(updateError).not.toBeNull()

  const { error: deleteError } = await parentA.client
    .from('message_reads')
    .delete()
    .eq('thread_id', id)
  expect(deleteError).not.toBeNull()
})

test('nouveau message : notification in-app aux autres participants, pas à l’expéditeur ni aux intrus', async () => {
  const { id } = await startThread(parentA.id, A, {
    studentId: studentA1,
    subject: 'Devoir de lecture',
    body: 'Bonjour, Lina a du mal avec les sons ch et ou.',
  })

  expect(await messageNotificationsFor(parentA.id, A, id)).toEqual([])
  for (const outsider of [parentOther, teacherA2]) {
    expect(await messageNotificationsFor(outsider.id, A, id)).toEqual([])
  }
  expect(await messageNotificationsFor(dirB.id, B, id)).toEqual([])

  const teacherRows = await messageNotificationsFor(teacherA.id, A, id)
  expect(teacherRows).toHaveLength(1)
  expect(teacherRows[0]).toMatchObject({
    user_id: teacherA.id,
    title: 'Nouveau message — A1 Lina',
    body: 'Devoir de lecture : Bonjour, Lina a du mal avec les sons ch et ou.',
    read_at: null,
  })
  expect(teacherRows[0].payload).toMatchObject({
    thread_id: id,
    student_id: studentA1,
  })
  expect(teacherRows[0].payload.message_id).toBeTruthy()

  // La direction et le secrétariat sont aussi participants du fil.
  expect(await messageNotificationsFor(dirA.id, A, id)).toHaveLength(1)
  expect(await messageNotificationsFor(secA.id, A, id)).toHaveLength(1)

  // RLS : le destinataire lit sa notification, l'intrus n'y voit rien.
  const { data: ownRows } = await teacherA.client
    .from('notifications')
    .select('id, type, title')
    .eq('id', teacherRows[0].id)
  expect(ownRows).toEqual([
    {
      id: teacherRows[0].id,
      type: 'message_received',
      title: 'Nouveau message — A1 Lina',
    },
  ])
  const { data: outsiderRows } = await parentOther.client
    .from('notifications')
    .select('id')
    .eq('id', teacherRows[0].id)
  expect(outsiderRows ?? []).toEqual([])
})

test('réponses : une seule notification non lue par fil, nouvel envoi après lecture', async () => {
  const { id } = await startThread(parentA.id, A, {
    studentId: studentA1,
    subject: 'Sortie scolaire',
    body: 'Faut-il une autorisation ?',
  })
  expect(await messageNotificationsFor(teacherA.id, A, id)).toHaveLength(1)
  expect(await messageNotificationsFor(dirA.id, A, id)).toHaveLength(1)

  // Réponse de l'enseignant : le parent est notifié ; l'enseignant (expéditeur)
  // et la direction (déjà une notification non lue pour ce fil) ne le sont pas.
  await sendMessage(teacherA.id, A, {
    threadId: id,
    body: 'Oui, le formulaire est dans le carnet.',
  })
  const parentRows = await messageNotificationsFor(parentA.id, A, id)
  expect(parentRows).toHaveLength(1)
  expect(parentRows[0].body).toBe(
    'Sortie scolaire : Oui, le formulaire est dans le carnet.',
  )
  expect(await messageNotificationsFor(teacherA.id, A, id)).toHaveLength(1)
  expect(await messageNotificationsFor(dirA.id, A, id)).toHaveLength(1)

  // La direction lit sa notification : le message suivant la notifie à nouveau.
  const dirRows = await messageNotificationsFor(dirA.id, A, id)
  const { error: readError } = await dirA.client
    .from('notifications')
    .update({ read_at: new Date().toISOString() })
    .eq('id', dirRows[0].id)
  expect(readError).toBeNull()

  await sendMessage(parentA.id, A, { threadId: id, body: 'Merci.' })
  expect(await messageNotificationsFor(dirA.id, A, id)).toHaveLength(2)
  // Dédup : toujours un seul non-lu pour l'enseignant et pour le parent.
  expect(await messageNotificationsFor(teacherA.id, A, id)).toHaveLength(1)
  expect(await messageNotificationsFor(parentA.id, A, id)).toHaveLength(1)
  // L'accusé de lecture du fil (message_reads) reste indépendant.
  expect(await unreadFor(dirA, A, id)).toBe(3)
})

test('fil sans message initial : aucune notification avant le premier message ; aperçu borné', async () => {
  const { id } = await startThread(parentA.id, A, {
    studentId: studentA1,
    subject: 'Fil vide',
  })
  for (const participant of [parentA, teacherA, dirA, secA]) {
    expect(await messageNotificationsFor(participant.id, A, id)).toEqual([])
  }

  await sendMessage(dirA.id, A, {
    threadId: id,
    body: `Suite ${'x'.repeat(400)}`,
  })
  const rows = await messageNotificationsFor(teacherA.id, A, id)
  expect(rows).toHaveLength(1)
  expect(rows[0].body?.length).toBeLessThanOrEqual(200)
  expect(rows[0].body?.endsWith('…')).toBe(true)
  expect(await messageNotificationsFor(dirA.id, A, id)).toEqual([])
})

test('canReadThread : lien de notification limité aux participants (RLS), ids invalides sans requête', async () => {
  // Participants du fil du parent A : parent, enseignant affecté, secrétariat, direction.
  for (const viewer of [parentA, teacherA, secA, dirA]) {
    expect(await canReadThread(viewer.client, A, threadId)).toBe(true)
  }
  // Non-participants : autre parent, enseignant d'une autre classe, direction d'une autre école.
  for (const outsider of [parentOther, teacherA2, dirB]) {
    expect(await canReadThread(outsider.client, A, threadId)).toBe(false)
  }
  // Mauvaise école, fil inexistant, id malformé ou vide.
  expect(await canReadThread(dirA.client, B, threadId)).toBe(false)
  expect(await canReadThread(dirA.client, A, crypto.randomUUID())).toBe(false)
  expect(await canReadThread(dirA.client, A, 'not-a-uuid')).toBe(false)
  expect(await canReadThread(dirA.client, A, '')).toBe(false)
  expect(await canReadThread(dirA.client, A, '   ')).toBe(false)
})

// --- Lot 26 : pièces jointes de la messagerie ---

const pdfBytes = new Uint8Array(Buffer.from('%PDF-1.4 fake content'))
const pngBytes = new Uint8Array(Buffer.from('fake-png-bytes'))

test('validateAttachments : nom nettoyé, type et taille contrôlés', () => {
  expect(sanitizeAttachmentFileName('..\\..\\secret\\Bulletin FINAL.pdf')).toBe(
    'Bulletin FINAL.pdf',
  )
  expect(sanitizeAttachmentFileName('  photo.PNG  ')).toBe('photo.PNG')
  expect(sanitizeAttachmentFileName('../../')).toBe('')
  expect(sanitizeAttachmentFileName('a\u0000b.png')).toBe('ab.png')
  expect(sanitizeAttachmentFileName('x'.repeat(250) + '.pdf')).toHaveLength(
    200,
  )

  const ok = validateAttachments([
    { fileName: 'bulletin.pdf', contentType: 'application/pdf', bytes: pdfBytes },
  ])
  expect(ok).toHaveLength(1)
  expect(ok[0].fileName).toBe('bulletin.pdf')

  expect(() => validateAttachments(undefined)).not.toThrow()
  expect(() =>
    validateAttachments([
      { fileName: 'a.png', contentType: 'image/png', bytes: pngBytes },
    ]),
  ).not.toThrow()
  // Type refusé (HTML/SVG/texte), vide ou nom inutilisable.
  for (const bad of [
    { fileName: 'x.html', contentType: 'text/html', bytes: pngBytes },
    { fileName: 'x.svg', contentType: 'image/svg+xml', bytes: pngBytes },
    { fileName: 'x.txt', contentType: 'text/plain', bytes: pngBytes },
    { fileName: '   ', contentType: 'image/png', bytes: pngBytes },
    { fileName: 'x.png', contentType: 'image/png', bytes: new Uint8Array() },
  ]) {
    expect(() => validateAttachments([bad])).toThrow('invalid_attachment')
  }
  expect(() =>
    validateAttachments([
      {
        fileName: 'big.pdf',
        contentType: 'application/pdf',
        bytes: new Uint8Array(ATTACHMENT_MAX_SIZE + 1),
      },
    ]),
  ).toThrow('attachment_too_large')
  expect(() =>
    validateAttachments(
      [1, 2, 3, 4].map((n) => ({
        fileName: `f${n}.png`,
        contentType: 'image/png',
        bytes: pngBytes,
      })),
    ),
  ).toThrow('too_many_attachments')
})

test('sendMessage avec pièces jointes : stockage, lecture RLS participants, liens signés', async () => {
  const { id: messageId } = await sendMessage(parentA.id, A, {
    threadId,
    body: 'Voici le carnet et une photo.',
    attachments: [
      {
        fileName: '..\\carnet.pdf',
        contentType: 'application/pdf',
        bytes: pdfBytes,
      },
      { fileName: 'photo.png', contentType: 'image/png', bytes: pngBytes },
    ],
  })

  // Métadonnées visibles par les participants uniquement.
  const { data: rows, error } = await teacherA.client
    .from('message_attachments')
    .select('id, message_id, file_name, mime_type, size_bytes, storage_path')
    .eq('message_id', messageId)
    .order('file_name', { ascending: true })
  expect(error).toBeNull()
  expect(rows).toHaveLength(2)
  expect(rows?.map((row) => row.file_name)).toEqual([
    'carnet.pdf',
    'photo.png',
  ])
  expect(rows?.[0].size_bytes).toBe(pdfBytes.byteLength)
  expect(rows?.[0].storage_path).toMatch(
    new RegExp(`^${A}/${threadId}/[0-9a-f-]{36}$`),
  )

  for (const outsider of [parentOther, teacherA2, dirB]) {
    const { data, error: outsiderError } = await outsider.client
      .from('message_attachments')
      .select('id')
      .eq('message_id', messageId)
    expect(outsiderError).toBeNull()
    expect(data).toEqual([])
  }

  // Objet stocké dans le bucket privé, téléchargeable par un participant
  // (politique storage) et refusé aux autres.
  const path = rows![0].storage_path as string
  const { data: downloaded, error: downloadError } = await parentA.client.storage
    .from(ATTACHMENT_BUCKET)
    .download(path)
  expect(downloadError).toBeNull()
  expect(
    Buffer.from(await downloaded!.arrayBuffer()).toString(),
  ).toBe('%PDF-1.4 fake content')
  const { error: outsiderDownload } = await parentOther.client.storage
    .from(ATTACHMENT_BUCKET)
    .download(path)
  expect(outsiderDownload).not.toBeNull()
  const { error: anonDownload } = await anon.storage
    .from(ATTACHMENT_BUCKET)
    .download(path)
  expect(anonDownload).not.toBeNull()

  // Liens signés : participants seulement, le fichier est lisible via l'URL.
  const links = await listThreadAttachmentLinks(dirA.client, threadId)
  const pdfLink = links.find(
    (link) => link.messageId === messageId && link.fileName === 'carnet.pdf',
  )
  if (!pdfLink) throw new Error('lien PDF manquant')
  expect(pdfLink.mimeType).toBe('application/pdf')
  expect(pdfLink.sizeBytes).toBe(pdfBytes.byteLength)
  const response = await fetch(pdfLink.url)
  expect(response.status).toBe(200)
  expect(await response.text()).toBe('%PDF-1.4 fake content')

  expect(await listThreadAttachmentLinks(parentOther.client, threadId)).toEqual(
    [],
  )
  expect(await listThreadAttachmentLinks(dirB.client, threadId)).toEqual([])
  expect(await listThreadAttachmentLinks(dirA.client, 'not-a-uuid')).toEqual(
    [],
  )
})

test("sendMessage avec pièces jointes : validation et échec sans message orphelin", async () => {
  const before = await admin
    .from('messages')
    .select('id')
    .eq('thread_id', threadId)

  await expect(
    sendMessage(parentA.id, A, {
      threadId,
      body: 'Pièce refusée',
      attachments: [
        { fileName: 'x.html', contentType: 'text/html', bytes: pngBytes },
      ],
    }),
  ).rejects.toThrow('invalid_attachment')

  await expect(
    sendMessage(parentA.id, A, {
      threadId,
      body: 'Trop lourd',
      attachments: [
        {
          fileName: 'big.pdf',
          contentType: 'application/pdf',
          bytes: new Uint8Array(ATTACHMENT_MAX_SIZE + 1),
        },
      ],
    }),
  ).rejects.toThrow('attachment_too_large')

  // Non-participant : refusé avant tout stockage.
  await expect(
    sendMessage(parentOther.id, A, {
      threadId,
      body: 'Intrus',
      attachments: [
        { fileName: 'x.png', contentType: 'image/png', bytes: pngBytes },
      ],
    }),
  ).rejects.toThrow('forbidden')

  // Texte obligatoire avec pièces jointes pour ouvrir un fil.
  await expect(
    startThread(parentA.id, A, {
      studentId: studentA1,
      subject: 'Sans texte',
      attachments: [
        { fileName: 'x.png', contentType: 'image/png', bytes: pngBytes },
      ],
    }),
  ).rejects.toThrow('invalid')

  const after = await admin
    .from('messages')
    .select('id')
    .eq('thread_id', threadId)
  expect(after.data?.length).toBe(before.data?.length)

  const { data: orphanRows } = await admin
    .from('message_attachments')
    .select('id')
    .eq('thread_id', threadId)
    .eq('file_name', 'x.png')
  expect(orphanRows).toEqual([])
})

test('RLS pièces jointes : insertion directe participant oui, usurpation et intrus refusés, lignes immuables', async () => {
  const { data: message } = await admin
    .from('messages')
    .insert({
      school_id: A,
      thread_id: threadId,
      sender_id: parentA.id,
      body: 'Message de test RLS',
    })
    .select('id')
    .single()
  const messageId = message!.id as string
  const insertRow = (userId: string, path: string) => ({
    school_id: A,
    thread_id: threadId,
    message_id: messageId,
    file_name: 'scan.png',
    mime_type: 'image/png',
    size_bytes: pngBytes.byteLength,
    storage_path: path,
    created_by: userId,
  })

  const ownPath = `${A}/${threadId}/${crypto.randomUUID()}`
  const { error: ownError } = await parentA.client
    .from('message_attachments')
    .insert(insertRow(parentA.id, ownPath))
  expect(ownError).toBeNull()

  // Usurpation de created_by.
  const { error: spoofError } = await parentA.client
    .from('message_attachments')
    .insert(insertRow(teacherA.id, `${A}/${threadId}/${crypto.randomUUID()}`))
  expect(spoofError).not.toBeNull()

  // Non-participant.
  const { error: outsiderError } = await parentOther.client
    .from('message_attachments')
    .insert(insertRow(parentOther.id, `${A}/${threadId}/${crypto.randomUUID()}`))
  expect(outsiderError).not.toBeNull()

  // Message d'un autre fil : refusé.
  const { data: otherThread } = await admin
    .from('message_threads')
    .select('id')
    .eq('school_id', A)
    .neq('id', threadId)
    .limit(1)
  if (otherThread && otherThread.length > 0) {
    const { error: crossError } = await parentA.client
      .from('message_attachments')
      .insert({
        ...insertRow(parentA.id, `${A}/${threadId}/${crypto.randomUUID()}`),
        thread_id: otherThread[0].id as string,
      })
    expect(crossError).not.toBeNull()
  }

  // Immuable : pas d'update ni de delete pour authenticated.
  const { error: updateError } = await parentA.client
    .from('message_attachments')
    .update({ file_name: 'modifié.png' })
    .eq('storage_path', ownPath)
  expect(updateError).not.toBeNull()
  const { data: afterUpdate } = await admin
    .from('message_attachments')
    .select('file_name')
    .eq('storage_path', ownPath)
    .single()
  expect(afterUpdate?.file_name).toBe('scan.png')

  const { error: deleteError } = await parentA.client
    .from('message_attachments')
    .delete()
    .eq('storage_path', ownPath)
  expect(deleteError).not.toBeNull()

  // Storage : insertion directe d'un participant dans un chemin de son fil
  // autorisée ; chemin d'un autre fil / école refusé.
  const objectPath = `${A}/${threadId}/${crypto.randomUUID()}`
  const { error: storageInsert } = await parentA.client.storage
    .from(ATTACHMENT_BUCKET)
    .upload(objectPath, pngBytes, { contentType: 'image/png' })
  expect(storageInsert).toBeNull()
  const { error: storageOutsider } = await parentOther.client.storage
    .from(ATTACHMENT_BUCKET)
    .upload(`${A}/${threadId}/${crypto.randomUUID()}`, pngBytes, {
      contentType: 'image/png',
    })
  expect(storageOutsider).not.toBeNull()
  const { error: storageWrongSchool } = await parentA.client.storage
    .from(ATTACHMENT_BUCKET)
    .upload(`${B}/${threadId}/${crypto.randomUUID()}`, pngBytes, {
      contentType: 'image/png',
    })
  expect(storageWrongSchool).not.toBeNull()
})

// --- Lot 28 : lecture inline des images ---

test('isImageAttachment : seules les images autorisées sont prévisualisables', () => {
  for (const mime of ['image/png', 'image/jpeg', 'image/webp']) {
    expect(isImageAttachment(mime)).toBe(true)
  }
  expect(isImageAttachment(' IMAGE/PNG ')).toBe(true)
  for (const mime of [
    'application/pdf',
    'image/gif',
    'image/svg+xml',
    'text/html',
    '',
    null,
    undefined,
  ]) {
    expect(isImageAttachment(mime)).toBe(false)
  }
})

// --- Lot 27 : notification de message avec pièces jointes ---

test('messageNotificationBody : aperçu, marqueur de pièces jointes, borne 200', () => {
  expect(messageNotificationBody('Sortie', 'Bonjour')).toBe(
    'Sortie : Bonjour',
  )
  expect(messageNotificationBody('Sortie', 'Bonjour', 1)).toBe(
    'Sortie : Bonjour · 1 pièce jointe',
  )
  expect(messageNotificationBody('Sortie', 'Bonjour', 3)).toBe(
    'Sortie : Bonjour · 3 pièces jointes',
  )
  // Les espaces de l'aperçu sont normalisés comme avant.
  expect(messageNotificationBody('Objet', '  a\n\nb  ', 0)).toBe('Objet : a b')
  // Même avec un objet et un texte très longs, le corps reste borné à 200.
  const long = messageNotificationBody('S'.repeat(200), 'x'.repeat(2000), 2)
  expect(long.length).toBeLessThanOrEqual(200)
  expect(long.endsWith(' · 2 pièces jointes')).toBe(true)
})

test('notification message_received : mentionne la pièce jointe', async () => {
  const { id } = await startThread(parentA.id, A, {
    studentId: studentA1,
    subject: 'Documents de rentrée',
    body: 'Vous trouverez la liste en pièce jointe.',
  })
  // La notification initiale (sans pièce jointe) reste inchangée.
  const initial = await messageNotificationsFor(teacherA.id, A, id)
  expect(initial).toHaveLength(1)
  expect(initial[0].body).toBe(
    'Documents de rentrée : Vous trouverez la liste en pièce jointe.',
  )

  // On marque lu pour que la réponse notifie à nouveau, avec 1 puis 2 PJ.
  for (const user of [teacherA, dirA, secA]) {
    const rows = await messageNotificationsFor(user.id, A, id)
    await admin
      .from('notifications')
      .update({ read_at: new Date().toISOString() })
      .eq('id', rows[0].id)
  }
  await sendMessage(parentA.id, A, {
    threadId: id,
    body: 'Voici le formulaire.',
    attachments: [
      { fileName: 'formulaire.pdf', contentType: 'application/pdf', bytes: pdfBytes },
    ],
  })
  const withOne = await messageNotificationsFor(teacherA.id, A, id)
  expect(withOne).toHaveLength(2)
  expect(
    withOne.some(
      (row) =>
        row.body ===
        'Documents de rentrée : Voici le formulaire. · 1 pièce jointe',
    ),
  ).toBe(true)

  // Déduplication inchangée : un non-lu existe déjà pour ce fil, le second
  // envoi ne crée pas de nouvelle notification.
  await sendMessage(parentA.id, A, {
    threadId: id,
    body: 'Et deux photos.',
    attachments: [
      { fileName: 'a.png', contentType: 'image/png', bytes: pngBytes },
      { fileName: 'b.png', contentType: 'image/png', bytes: pngBytes },
    ],
  })
  expect(await messageNotificationsFor(teacherA.id, A, id)).toHaveLength(2)
  expect(await messageNotificationsFor(dirA.id, A, id)).toHaveLength(2)

  // Nouveau fil avec deux pièces jointes dès le message initial.
  const second = await startThread(parentA.id, A, {
    studentId: studentA1,
    subject: 'Photos',
    body: 'Deux photos.',
    attachments: [
      { fileName: 'a.png', contentType: 'image/png', bytes: pngBytes },
      { fileName: 'b.png', contentType: 'image/png', bytes: pngBytes },
    ],
  })
  const rows = await messageNotificationsFor(teacherA.id, A, second.id)
  expect(rows).toHaveLength(1)
  expect(rows[0].body).toBe('Photos : Deux photos. · 2 pièces jointes')
})

test('startThread avec message initial et pièce jointe', async () => {
  const { id } = await startThread(parentA.id, A, {
    studentId: studentA1,
    subject: 'Photo du tableau',
    body: 'Voici la photo prise en classe.',
    attachments: [
      { fileName: 'tableau.png', contentType: 'image/png', bytes: pngBytes },
    ],
  })
  const { data: messages } = await teacherA.client
    .from('messages')
    .select('id')
    .eq('thread_id', id)
  expect(messages).toHaveLength(1)
  const links = await listThreadAttachmentLinks(teacherA.client, id)
  expect(links.map((link) => link.fileName)).toEqual(['tableau.png'])
  expect(links[0].messageId).toBe(messages![0].id)
})
