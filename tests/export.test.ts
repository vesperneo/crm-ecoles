import type { SupabaseClient } from '@supabase/supabase-js'
import { beforeAll, expect, test } from 'vitest'
import { parseStudentsCsv } from '../lib/import'
import { buildStudentsCsv } from '../lib/server/export'
import { createStudent } from '../lib/server/students'
import { addMember, admin, createSchool, createUser } from './helpers'

let A: string
let dir: { id: string; client: SupabaseClient }

beforeAll(async () => {
  A = await createSchool(`Ecole export ${crypto.randomUUID()}`)
  dir = await createUser(`dir-${crypto.randomUUID()}@test.ma`)
  await addMember(A, dir.id, 'direction')

  await createStudent(dir.id, A, {
    firstName: 'Lina',
    lastName: 'Benali',
    cycle: 'primaire',
    level: 'CM1',
    birthDate: '2015-03-10',
  })
  await createStudent(dir.id, A, {
    firstName: 'Adam',
    lastName: 'Idrissi',
    cycle: 'primaire',
    level: 'CE1',
  })
})

test('buildStudentsCsv : en-tête et lignes au format import', async () => {
  const csv = await buildStudentsCsv(admin, A)
  const lines = csv.trim().split(/\r?\n/)

  expect(lines[0]).toBe('last_name;first_name;birth_date;cycle;level;email')
  expect(lines.length).toBe(3) // en-tête + 2 élèves (tri par nom)
  expect(lines[1]).toBe('Benali;Lina;2015-03-10;primaire;CM1;')
  expect(lines[2]).toBe('Idrissi;Adam;;primaire;CE1;')
})

test('export → import : round-trip compatible', async () => {
  const csv = await buildStudentsCsv(admin, A)
  const result = parseStudentsCsv(csv)

  expect(result.ok).toBe(true)
  if (result.ok) {
    expect(result.rows.length).toBe(2)
    expect(result.rows.every((row) => row.ok)).toBe(true)
  }
})

test('échappement CSV : guillemets et point-virgule', async () => {
  const C = await createSchool(`Ecole esc ${crypto.randomUUID()}`)
  await addMember(C, dir.id, 'direction')
  await createStudent(dir.id, C, {
    firstName: 'Jean-Baptiste "JJ"',
    lastName: 'Mohamed; Ali',
    cycle: 'primaire',
    level: 'CE1',
  })

  const csv = await buildStudentsCsv(admin, C)
  const lines = csv.trim().split(/\r?\n/)
  // Le nom contient `;` et des guillemets → champ entre guillemets, `"` doublé.
  expect(lines[1]).toContain('"Mohamed; Ali"')
  expect(lines[1]).toContain('"Jean-Baptiste ""JJ"""')

  // Le round-trip relit correctement les champs échappés.
  const result = parseStudentsCsv(csv)
  expect(result.ok).toBe(true)
  if (result.ok) {
    const row = result.rows[0]
    expect(row.ok && row.data.lastName).toBe('Mohamed; Ali')
    expect(row.ok && row.data.firstName).toBe('Jean-Baptiste "JJ"')
  }
})