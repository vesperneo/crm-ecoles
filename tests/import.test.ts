import { beforeAll, expect, test } from 'vitest'
import {
  IMPORT_COLUMNS,
  IMPORT_MAX_ROWS,
  parseStudentsCsv,
  validateImportRows,
} from '../lib/import'
import { importStudents } from '../lib/server/import-students'
import {
  addMember,
  admin,
  createSchool,
  createUser,
} from './helpers'

let A: string
let dirA: { id: string; email: string }
let secA: { id: string; email: string }
let teacherA: { id: string; email: string }

beforeAll(async () => {
  A = await createSchool(`Ecole A ${crypto.randomUUID()}`)
  dirA = await createUser(`dir-a-${crypto.randomUUID()}@test.ma`)
  secA = await createUser(`sec-a-${crypto.randomUUID()}@test.ma`)
  teacherA = await createUser(`ens-a-${crypto.randomUUID()}@test.ma`)
  await addMember(A, dirA.id, 'direction')
  await addMember(A, secA.id, 'secretariat')
  await addMember(A, teacherA.id, 'enseignant')
})

test('parse un CSV valide avec séparateur point-virgule', () => {
  const csv = [
    'last_name;first_name;birth_date;cycle;level;email',
    'Benali;Amine;2018-04-12;primaire;4AP;',
    'Alaoui;Yassine;;college;1AC;yassine@example.com',
  ].join('\n')

  const result = parseStudentsCsv(csv)
  expect(result.ok).toBe(true)
  if (!result.ok) return
  expect(result.rows).toEqual([
    {
      ok: true,
      index: 2,
      data: {
        lastName: 'Benali',
        firstName: 'Amine',
        birthDate: '2018-04-12',
        cycle: 'primaire',
        level: '4AP',
        email: null,
      },
    },
    {
      ok: true,
      index: 3,
      data: {
        lastName: 'Alaoui',
        firstName: 'Yassine',
        birthDate: null,
        cycle: 'college',
        level: '1AC',
        email: 'yassine@example.com',
      },
    },
  ])
})

test('détecte le séparateur virgule', () => {
  const csv = [
    'last_name,first_name,birth_date,cycle,level,email',
    'Benali,Amine,,primaire,4AP,',
  ].join('\n')

  const result = parseStudentsCsv(csv)
  expect(result.ok).toBe(true)
  if (!result.ok) return
  expect(result.rows).toHaveLength(1)
  expect(result.rows[0]).toMatchObject({
    ok: true,
    data: { lastName: 'Benali', firstName: 'Amine' },
  })
})

test('gère le BOM et les guillemets', () => {
  const csv = [
    'last_name;first_name;birth_date;cycle;level;email',
    '"Ben Ali";Amine;;primaire;4AP;',
  ].join('\n')

  const result = parseStudentsCsv(`\uFEFF${csv}`)
  expect(result.ok).toBe(true)
  if (!result.ok) return
  expect(result.rows[0]).toMatchObject({
    ok: true,
    data: { lastName: 'Ben Ali' },
  })
})

test('reconnaît les en-têtes dans le désordre', () => {
  const csv = [
    'level;email;last_name;cycle;first_name;birth_date',
    '4AP;;Benali;primaire;Amine;',
  ].join('\n')

  const result = parseStudentsCsv(csv)
  expect(result.ok).toBe(true)
  if (!result.ok) return
  expect(result.rows[0]).toMatchObject({
    ok: true,
    data: {
      lastName: 'Benali',
      firstName: 'Amine',
      cycle: 'primaire',
      level: '4AP',
    },
  })
})

test('normalise le niveau en majuscules', () => {
  const csv = [
    'last_name;first_name;birth_date;cycle;level;email',
    'Benali;Amine;;primaire;4ap;',
  ].join('\n')

  const result = parseStudentsCsv(csv)
  expect(result.ok).toBe(true)
  if (!result.ok) return
  expect(result.rows[0]).toMatchObject({
    ok: true,
    data: { level: '4AP' },
  })
})

test('refuse un fichier vide', () => {
  expect(parseStudentsCsv('')).toEqual({
    ok: false,
    error: 'empty_file',
  })
  expect(parseStudentsCsv('  \n \n')).toEqual({
    ok: false,
    error: 'empty_file',
  })
})

test('refuse des en-têtes incomplets', () => {
  const csv = [
    'last_name;first_name;cycle;level',
    'Benali;Amine;primaire;4AP',
  ].join('\n')

  expect(parseStudentsCsv(csv)).toEqual({
    ok: false,
    error: 'invalid_headers',
  })
})

test('refuse trop de lignes', () => {
  const header = IMPORT_COLUMNS.join(';')
  const row = 'Benali;Amine;;primaire;4AP;'
  const csv = [
    header,
    ...Array.from({ length: IMPORT_MAX_ROWS + 1 }, () => row),
  ].join('\n')

  expect(parseStudentsCsv(csv)).toEqual({
    ok: false,
    error: 'file_too_large',
  })
})

test('valide chaque ligne et signale les doublons', () => {
  const csv = [
    'last_name;first_name;birth_date;cycle;level;email',
    ';Amine;;primaire;4AP;',
    'Benali;;2018-04-12;primaire;4AP;',
    'X;Y;;primaire;99;',
    'X;Y;;lycee;4AP;',
    'X;Y;12/04/2018;primaire;4AP;',
    'X;Y;;college;1AC;',
    'X;Y;;primaire;4AP;x@y',
    'X;Y;;college;1AC;bad-email',
    'Doublon;Test;;primaire;4AP;',
    'Doublon;Test;;primaire;4AP;',
  ].join('\n')

  const result = parseStudentsCsv(csv)
  expect(result.ok).toBe(true)
  if (!result.ok) return
  expect(result.rows.map((row) => (row.ok ? 'ok' : row.error))).toEqual([
    'invalid',
    'invalid',
    'invalid',
    'invalid',
    'invalid',
    'email_required',
    'account_forbidden_for_primaire',
    'invalid',
    'ok',
    'duplicate_row',
  ])
})

test('validateImportRows revalide un payload client', () => {
  const { valid, invalid } = validateImportRows([
    {
      index: 2,
      data: {
        lastName: 'Benali',
        firstName: 'Amine',
        birthDate: null,
        cycle: 'primaire',
        level: '4AP',
        email: null,
      },
    },
    { index: 3, data: 'garbage' },
    {
      index: 4,
      data: {
        lastName: 'Benali',
        firstName: 'Amine',
        birthDate: null,
        cycle: 'primaire',
        level: '4AP',
        email: null,
      },
    },
  ])

  expect(valid).toHaveLength(1)
  expect(valid[0].index).toBe(2)
  expect(invalid).toEqual([
    { index: 3, error: 'invalid' },
    { index: 4, error: 'duplicate_row' },
  ])
})

test('importe des élèves primaires', async () => {
  const results = await importStudents(secA.id, A, [
    {
      index: 2,
      data: {
        lastName: 'Importé',
        firstName: 'Un',
        birthDate: null,
        cycle: 'primaire',
        level: '4AP',
        email: null,
      },
    },
    {
      index: 3,
      data: {
        lastName: 'Importé',
        firstName: 'Deux',
        birthDate: null,
        cycle: 'primaire',
        level: '5AP',
        email: null,
      },
    },
  ])

  expect(results).toHaveLength(2)
  expect(results.every((result) => result.ok)).toBe(true)

  const { data, error } = await admin
    .from('students')
    .select('first_name')
    .eq('school_id', A)
    .eq('last_name', 'Importé')
  expect(error).toBeNull()
  expect(data).toHaveLength(2)
})

test('refuse un enseignant', async () => {
  await expect(
    importStudents(teacherA.id, A, [
      {
        index: 2,
        data: {
          lastName: 'X',
          firstName: 'Y',
          birthDate: null,
          cycle: 'primaire',
          level: '4AP',
          email: null,
        },
      },
    ]),
  ).rejects.toThrow('forbidden')
})

test('crée le compte d’un élève de collège importé', async () => {
  const collegeUser = await createUser(
    `college-import-${crypto.randomUUID()}@test.ma`,
  )

  const results = await importStudents(secA.id, A, [
    {
      index: 2,
      data: {
        lastName: 'CollegeImport',
        firstName: 'Un',
        birthDate: null,
        cycle: 'college',
        level: '1AC',
        email: collegeUser.email,
      },
    },
  ])

  expect(results).toHaveLength(1)
  expect(results[0].ok).toBe(true)

  const { data: student } = await admin
    .from('students')
    .select('user_id, cycle')
    .eq('school_id', A)
    .eq('last_name', 'CollegeImport')
  expect(student).toEqual([
    { user_id: collegeUser.id, cycle: 'college' },
  ])

  const { data: roles } = await admin
    .from('memberships')
    .select('role')
    .eq('school_id', A)
    .eq('user_id', collegeUser.id)
  expect(roles).toEqual([{ role: 'eleve' }])
})

test('rapporte les erreurs par ligne sans rien créer', async () => {
  const results = await importStudents(secA.id, A, [
    {
      index: 2,
      data: {
        lastName: 'Invalide',
        firstName: 'Niveau',
        birthDate: null,
        cycle: 'primaire',
        level: '99',
        email: null,
      },
    },
    {
      index: 3,
      data: {
        lastName: 'Invalide',
        firstName: 'Email',
        birthDate: null,
        cycle: 'primaire',
        level: '4AP',
        email: 'x@y.ma',
      },
    },
  ])

  expect(results).toEqual([
    { index: 2, ok: false, error: 'invalid' },
    { index: 3, ok: false, error: 'account_forbidden_for_primaire' },
  ])

  const { data } = await admin
    .from('students')
    .select('id')
    .eq('school_id', A)
    .eq('last_name', 'Invalide')
  expect(data ?? []).toEqual([])
})