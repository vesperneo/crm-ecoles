import type { SupabaseClient } from '@supabase/supabase-js'
import { beforeAll, expect, test } from 'vitest'
import { sendMessage, startThread } from '../lib/server/messaging'
import { addGuardian, createStudent } from '../lib/server/students'
import { addMember, admin, createSchool, createUser } from './helpers'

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
