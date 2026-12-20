import type { SupabaseClient } from '@supabase/supabase-js'
import { CYCLES, LEVELS_BY_CYCLE, type EducationCycle } from '../levels'

export type SchoolLevelCatalog = Record<EducationCycle, readonly string[]>

type SchoolLevelRow = {
  cycle: EducationCycle
  label: string
  position: number
}

/**
 * Level catalog for a school. Returns the school's active `school_levels`
 * rows grouped by cycle (ordered by position); falls back to the default
 * catalog (`LEVELS_BY_CYCLE`) when the school has no active rows. Lot 10b —
 * consumed by the app pages/actions in lot 10c (per-school management UI).
 */
export async function listSchoolLevels(
  schoolId: string,
  supabase: SupabaseClient,
): Promise<SchoolLevelCatalog> {
  const { data, error } = await supabase
    .from('school_levels')
    .select('cycle, label, position')
    .eq('school_id', schoolId)
    .eq('is_active', true)
    .order('position')
  if (error) throw error

  const rows = (data ?? []) as unknown as SchoolLevelRow[]
  if (rows.length === 0) return LEVELS_BY_CYCLE

  const catalog = {} as Record<EducationCycle, string[]>
  for (const cycle of CYCLES) catalog[cycle] = []
  for (const row of rows) {
    if (catalog[row.cycle]) catalog[row.cycle].push(row.label)
  }
  return catalog
}

/**
 * Resolves the cycle of a level within a school catalog (lot 10c-iii).
 * Replaces the global `cycleForLevel` in creation actions so that school-
 * specific (custom) levels resolve to their cycle. Returns `null` when the
 * level is not in the catalog (e.g. deactivated or unknown).
 */
export function cycleForLevelIn(
  catalog: SchoolLevelCatalog,
  level: string,
): EducationCycle | null {
  for (const cycle of CYCLES) {
    if (catalog[cycle].includes(level)) return cycle
  }
  return null
}