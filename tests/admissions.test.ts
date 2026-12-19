import type { SupabaseClient } from '@supabase/supabase-js'
import { beforeAll, expect, test } from 'vitest'
import { convertLead } from '../lib/server/leads'
import { addMember, admin, createSchool, createUser } from './helpers'

type TestUser = { id: string; email: string; client: SupabaseClient }

let A: string
let B: string
let dirA: TestUser
let secA: TestUser
let teacherA: TestUser
let dirB: TestUser
let collegeAccount: TestUser
let leadA: string
let leadPrimaryA: string
let leadB: string

beforeAll(async () => {
  A = await createSchool(`Ecole A ${crypto.randomUUID()}`)
  B = await createSchool(`Ecole B ${crypto.randomUUID()}`)
  dirA = await createUser(`dir-a-${crypto.randomUUID()}@test.ma`)
  secA = await createUser(`sec-a-${crypto.randomUUID()}@test.ma`)
  teacherA = await createUser(`ens-a-${crypto.randomUUID()}@test.ma`)
  dirB = await createUser(`dir-b-${crypto.randomUUID()}@test.ma`)
  collegeAccount = await createUser(`eleve-${crypto.randomUUID()}@test.ma`)
  await addMember(A, dirA.id, 'direction')
  await addMember(A, secA.id, 'secretariat')
  await addMember(A, teacherA.id, 'enseignant')
  await addMember(B, dirB.id, 'direction')

  const lA = await secA.client
    .from('leads')
    .insert({
      school_id: A,
      first_name: 'Youssef',
      last_name: 'Alaoui',
      email: collegeAccount.email,
      desired_cycle: 'college',
      desired_level: '1AC',
    })
    .select('id')
    .single()
  if (lA.error) throw lA.error
  leadA = lA.data.id as string

  const lP = await secA.client
    .from('leads')
    .insert({
      school_id: A,
      first_name: 'Salma',
      last_name: 'Bennani',
      email: `parent-${crypto.randomUUID()}@test.ma`,
      desired_cycle: 'primaire',
      desired_level: 'CE1',
    })
    .select('id')
    .single()
  if (lP.error) throw lP.error
  leadPrimaryA = lP.data.id as string

  const lB = await dirB.client
    .from('leads')
    .insert({
      school_id: B,
      first_name: 'Sara',
      last_name: 'B1',
      email: `parent-${crypto.randomUUID()}@test.ma`,
      desired_cycle: 'primaire',
      desired_level: 'CP',
    })
    .select('id')
    .single()
  if (lB.error) throw lB.error
  leadB = lB.data.id as string
})

test('le secrétariat crée une demande, la direction la lit, pas l’enseignant', async () => {
  const { data: dirData, error } = await dirA.client
    .from('leads')
    .select('id')
    .eq('id', leadA)
  expect(error).toBeNull()
  expect(dirData).toEqual([{ id: leadA }])

  const { data: teacherData, error: teacherError } = await teacherA.client
    .from('leads')
    .select('id')
  expect(teacherError).toBeNull()
  expect(teacherData).toEqual([])
})

test('la direction de A ne voit pas les demandes de B', async () => {
  const { data, error } = await dirA.client
    .from('leads')
    .select('id, school_id')
  expect(error).toBeNull()
  expect(data?.every((row) => row.school_id === A)).toBe(true)
  expect(data?.some((row) => row.id === leadB)).toBe(false)
})

test('un enseignant ne peut pas créer de demande', async () => {
  const { error } = await teacherA.client.from('leads').insert({
    school_id: A,
    first_name: 'Interdit',
    last_name: 'Enseignant',
    email: 'x@test.ma',
    desired_cycle: 'primaire',
    desired_level: 'CP',
  })
  expect(error).not.toBeNull()
})

test('une direction d’une autre école ne modifie pas une demande', async () => {
  const { data, error } = await dirB.client
    .from('leads')
    .update({ status: 'contacted' })
    .eq('id', leadA)
    .select('id')
  expect(error).toBeNull()
  expect(data ?? []).toEqual([])
})

test('convertir une demande de collège crée l’élève et son compte', async () => {
  const created = await convertLead(secA.id, leadA)
  expect(created.userId).toBe(collegeAccount.id)

  const { data: lead } = await secA.client
    .from('leads')
    .select('status, student_id')
    .eq('id', leadA)
    .single()
  expect(lead).toEqual({ status: 'enrolled', student_id: created.studentId })

  const { data: student } = await collegeAccount.client
    .from('students')
    .select('id, cycle, level')
    .eq('id', created.studentId)
  expect(student).toEqual([
    { id: created.studentId, cycle: 'college', level: '1AC' },
  ])

  const { data: roles } = await admin
    .from('memberships')
    .select('role')
    .eq('school_id', A)
    .eq('user_id', collegeAccount.id)
  expect(roles).toEqual([{ role: 'eleve' }])
})

test('convertir une demande de primaire ne crée pas de compte', async () => {
  const created = await convertLead(dirA.id, leadPrimaryA)
  expect(created.userId).toBeNull()

  const { data: lead } = await dirA.client
    .from('leads')
    .select('status, student_id')
    .eq('id', leadPrimaryA)
    .single()
  expect(lead).toEqual({ status: 'enrolled', student_id: created.studentId })
})

test('un enseignant ne peut pas convertir une demande', async () => {
  await expect(convertLead(teacherA.id, leadB)).rejects.toThrow('forbidden')
})
