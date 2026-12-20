import { beforeAll, expect, test } from 'vitest'
import { validateStudentPayload } from '../lib/import'
import { CYCLES, LEVELS_BY_CYCLE, cycleForLevel } from '../lib/levels'
import {
  cycleForLevelIn,
  listSchoolLevels,
} from '../lib/server/school-levels'
import { admin, createSchool } from './helpers'

let A: string
let B: string

beforeAll(async () => {
  A = await createSchool(`Ecole A ${crypto.randomUUID()}`)
  B = await createSchool(`Ecole B ${crypto.randomUUID()}`)
})

test('le catalogue par défaut couvre maternelle + les deux systèmes', () => {
  expect(CYCLES).toEqual(['maternelle', 'primaire', 'college'])
  expect(LEVELS_BY_CYCLE.maternelle).toContain('TPS')
  expect(LEVELS_BY_CYCLE.primaire).toContain('1AP')
  expect(LEVELS_BY_CYCLE.primaire).toContain('CP')
  expect(cycleForLevel('TPS')).toBe('maternelle')
  expect(cycleForLevel('CP')).toBe('primaire')
  expect(cycleForLevel('1AP')).toBe('primaire')
  expect(cycleForLevel('1AC')).toBe('college')
  expect(cycleForLevel('INCONNU')).toBeNull()
})

test('import : ligne maternelle valide sans email', () => {
  const result = validateStudentPayload({
    lastName: 'Benali',
    firstName: 'Lina',
    birthDate: '',
    cycle: 'maternelle',
    level: 'TPS',
    email: '',
  })
  expect('data' in result).toBe(true)
})

test('import : maternelle avec email refusé (pas de compte)', () => {
  const result = validateStudentPayload({
    lastName: 'Benali',
    firstName: 'Lina',
    birthDate: '',
    cycle: 'maternelle',
    level: 'TPS',
    email: 'lina@test.ma',
  })
  expect('error' in result && result.error).toBe(
    'account_forbidden_for_primaire',
  )
})

test('listSchoolLevels : défaut si catalogue vide', async () => {
  const catalog = await listSchoolLevels(A, admin)
  expect(catalog).toEqual(LEVELS_BY_CYCLE)
})

test('cycleForLevelIn résout depuis un catalogue personnalisé', () => {
  const catalog = {
    maternelle: ['TPS', 'PS'],
    primaire: ['CP', 'CE1'],
    college: ['1AC'],
  }
  expect(cycleForLevelIn(catalog, 'CE1')).toBe('primaire')
  expect(cycleForLevelIn(catalog, 'TPS')).toBe('maternelle')
  expect(cycleForLevelIn(catalog, '1AC')).toBe('college')
  expect(cycleForLevelIn(catalog, '1AP')).toBeNull()
})

test('listSchoolLevels : catalogue école personnalisé, inactifs exclus', async () => {
  const { error } = await admin.from('school_levels').insert([
    {
      school_id: B,
      cycle: 'primaire',
      label: 'CP',
      position: 1,
      is_active: true,
    },
    {
      school_id: B,
      cycle: 'college',
      label: '1AC',
      position: 1,
      is_active: true,
    },
    {
      school_id: B,
      cycle: 'primaire',
      label: 'CE1',
      position: 2,
      is_active: false,
    },
  ])
  expect(error).toBeNull()

  const catalog = await listSchoolLevels(B, admin)
  expect(catalog.primaire).toEqual(['CP'])
  expect(catalog.college).toEqual(['1AC'])
  expect(catalog.maternelle).toEqual([])
})