import {
  validateStudentPayload,
  type ImportRowResult,
} from '../import'
import { assertActiveSchoolStaff } from './admin'
import { createStudent } from './students'

const KNOWN_ERRORS = new Set([
  'invalid',
  'email_required',
  'account_forbidden_for_primaire',
])

function mapImportError(error: unknown): string {
  const message = error instanceof Error ? error.message : ''
  if (KNOWN_ERRORS.has(message)) return message
  if (message.includes('duplicate key')) return 'duplicate'
  return 'error'
}

export async function importStudents(
  callerId: string,
  schoolId: string,
  rows: { index: number; data: unknown }[],
): Promise<ImportRowResult[]> {
  await assertActiveSchoolStaff(callerId, schoolId, [
    'direction',
    'secretariat',
  ])

  const results: ImportRowResult[] = []

  for (const row of rows) {
    const validated = validateStudentPayload(row.data)
    if ('error' in validated) {
      results.push({ index: row.index, ok: false, error: validated.error })
      continue
    }

    try {
      const created = await createStudent(callerId, schoolId, {
        firstName: validated.data.firstName,
        lastName: validated.data.lastName,
        birthDate: validated.data.birthDate,
        cycle: validated.data.cycle,
        level: validated.data.level,
        email: validated.data.email,
      })
      results.push({
        index: row.index,
        ok: true,
        studentId: created.studentId,
      })
    } catch (error) {
      results.push({ index: row.index, ok: false, error: mapImportError(error) })
    }
  }

  return results
}