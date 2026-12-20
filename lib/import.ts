import { CYCLES, LEVELS_BY_CYCLE, type EducationCycle } from './levels'

export const IMPORT_COLUMNS = [
  'last_name',
  'first_name',
  'birth_date',
  'cycle',
  'level',
  'email',
] as const

export const IMPORT_MAX_ROWS = 200

export type StudentRowPayload = {
  lastName: string
  firstName: string
  birthDate: string | null
  cycle: EducationCycle
  level: string
  email: string | null
}

export type ParsedRow =
  | { ok: true; index: number; data: StudentRowPayload }
  | { ok: false; index: number; error: string }

export type CsvParseResult =
  | { ok: true; rows: ParsedRow[] }
  | { ok: false; error: string }

export type ValidatedImportRow = { index: number; data: StudentRowPayload }

export type ImportRowResult = {
  index: number
  ok: boolean
  studentId?: string
  error?: string
}

export type ImportPreviewState = {
  phase: 'preview'
  rows: ParsedRow[]
  validCount: number
  invalidCount: number
}

export type ImportResultsState = {
  phase: 'results'
  results: ImportRowResult[]
  importedCount: number
  failedCount: number
}

export type ImportState =
  | ImportPreviewState
  | ImportResultsState
  | { phase: 'error'; error: string }
  | null

type RawRow = {
  lastName: string
  firstName: string
  birthDate: string
  cycle: string
  level: string
  email: string
}

function isEmail(value: string): boolean {
  return /^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(value)
}

function validateRawRow(
  raw: RawRow,
): { data: StudentRowPayload } | { error: string } {
  const lastName = raw.lastName.trim()
  const firstName = raw.firstName.trim()
  const birthDate = raw.birthDate.trim()
  const cycle = raw.cycle.trim().toLowerCase()
  const level = raw.level.trim().toUpperCase()
  const email = raw.email.trim().toLowerCase()

  if (!lastName || !firstName) return { error: 'invalid' }
  if (!(CYCLES as readonly string[]).includes(cycle)) {
    return { error: 'invalid' }
  }
  if (!LEVELS_BY_CYCLE[cycle as EducationCycle].includes(level)) {
    return { error: 'invalid' }
  }
  if (birthDate) {
    if (!/^\d{4}-\d{2}-\d{2}$/.test(birthDate)) return { error: 'invalid' }
    const date = new Date(`${birthDate}T00:00:00Z`)
    if (
      Number.isNaN(date.getTime()) ||
      date.toISOString().slice(0, 10) !== birthDate
    ) {
      return { error: 'invalid' }
    }
  }
  if (cycle === 'college') {
    if (!email) return { error: 'email_required' }
    if (!isEmail(email)) return { error: 'invalid' }
  } else if (email) {
    return { error: 'account_forbidden_for_primaire' }
  }

  return {
    data: {
      lastName,
      firstName,
      birthDate: birthDate || null,
      cycle: cycle as EducationCycle,
      level,
      email: email || null,
    },
  }
}

function duplicateKey(data: StudentRowPayload): string {
  return [data.lastName, data.firstName, data.birthDate ?? '', data.level].join(
    '|',
  )
}

function stripBom(content: string): string {
  return content.charCodeAt(0) === 0xfeff ? content.slice(1) : content
}

function detectDelimiter(headerLine: string): string {
  const semicolons = (headerLine.match(/;/g) ?? []).length
  const commas = (headerLine.match(/,/g) ?? []).length
  return semicolons >= commas && semicolons > 0 ? ';' : ','
}

function parseCsvLine(line: string, delimiter: string): string[] {
  const fields: string[] = []
  let current = ''
  let inQuotes = false

  for (let index = 0; index < line.length; index += 1) {
    const char = line[index]
    if (inQuotes) {
      if (char === '"') {
        if (line[index + 1] === '"') {
          current += '"'
          index += 1
        } else {
          inQuotes = false
        }
      } else {
        current += char
      }
    } else if (char === '"' && current === '') {
      inQuotes = true
    } else if (char === delimiter) {
      fields.push(current)
      current = ''
    } else {
      current += char
    }
  }

  fields.push(current)
  return fields
}

export function parseStudentsCsv(content: string): CsvParseResult {
  const normalized = stripBom(content).replace(/\r\n?/g, '\n')
  const lines = normalized.split('\n').filter((line) => line.trim() !== '')
  if (lines.length === 0) return { ok: false, error: 'empty_file' }

  const headerLine = lines[0]
  const delimiter = detectDelimiter(headerLine)
  const headers = parseCsvLine(headerLine, delimiter).map((header) =>
    header.trim().toLowerCase(),
  )

  const columnIndex = new Map<string, number>()
  for (const column of IMPORT_COLUMNS) {
    const index = headers.indexOf(column)
    if (index === -1) return { ok: false, error: 'invalid_headers' }
    columnIndex.set(column, index)
  }

  const dataLines = lines.slice(1)
  if (dataLines.length > IMPORT_MAX_ROWS) {
    return { ok: false, error: 'file_too_large' }
  }

  const seen = new Set<string>()
  const rows: ParsedRow[] = dataLines.map((line, position) => {
    const index = position + 2
    const values = parseCsvLine(line, delimiter)
    const pick = (column: string): string => {
      const columnPosition = columnIndex.get(column)
      if (columnPosition === undefined) return ''
      return (values[columnPosition] ?? '').trim()
    }

    const result = validateRawRow({
      lastName: pick('last_name'),
      firstName: pick('first_name'),
      birthDate: pick('birth_date'),
      cycle: pick('cycle'),
      level: pick('level'),
      email: pick('email'),
    })
    if ('error' in result) {
      return { ok: false, index, error: result.error }
    }

    const key = duplicateKey(result.data)
    if (seen.has(key)) {
      return { ok: false, index, error: 'duplicate_row' }
    }
    seen.add(key)

    return { ok: true, index, data: result.data }
  })

  return { ok: true, rows }
}

export function validateStudentPayload(
  data: unknown,
): { data: StudentRowPayload } | { error: string } {
  if (typeof data !== 'object' || data === null) return { error: 'invalid' }
  const fields = data as Record<string, unknown>
  return validateRawRow({
    lastName: typeof fields.lastName === 'string' ? fields.lastName : '',
    firstName: typeof fields.firstName === 'string' ? fields.firstName : '',
    birthDate:
      typeof fields.birthDate === 'string' ? fields.birthDate : '',
    cycle: typeof fields.cycle === 'string' ? fields.cycle : '',
    level: typeof fields.level === 'string' ? fields.level : '',
    email: typeof fields.email === 'string' ? fields.email : '',
  })
}

export function validateImportRows(
  items: unknown[],
): {
  valid: ValidatedImportRow[]
  invalid: { index: number; error: string }[]
} {
  const valid: ValidatedImportRow[] = []
  const invalid: { index: number; error: string }[] = []
  const seen = new Set<string>()

  items.forEach((item, position) => {
    const fallbackIndex = position + 1
    if (typeof item !== 'object' || item === null) {
      invalid.push({ index: fallbackIndex, error: 'invalid' })
      return
    }

    const record = item as { index?: unknown; data?: unknown }
    const index =
      typeof record.index === 'number' ? record.index : fallbackIndex

    const result = validateStudentPayload(record.data)
    if ('error' in result) {
      invalid.push({ index, error: result.error })
      return
    }

    const key = duplicateKey(result.data)
    if (seen.has(key)) {
      invalid.push({ index, error: 'duplicate_row' })
      return
    }
    seen.add(key)

    valid.push({ index, data: result.data })
  })

  return { valid, invalid }
}