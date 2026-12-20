export type EducationCycle = 'maternelle' | 'primaire' | 'college'

// Default catalog (lot 10b, ADR « niveaux configurables »). Each school can
// override it via its `school_levels` catalog (lot 10c); `listSchoolLevels`
// falls back to this when the school has no active rows. Defaults include
// both the Moroccan primaire (1AP–6AP) and the French primaire (CP–CM2),
// plus maternelle (TPS/PS/MS/GS) and college (1AC–3AC) — the « les deux »
// decision; schools trim their own catalog later.
export const LEVELS_BY_CYCLE: Record<EducationCycle, readonly string[]> = {
  maternelle: ['TPS', 'PS', 'MS', 'GS'],
  primaire: [
    '1AP',
    '2AP',
    '3AP',
    '4AP',
    '5AP',
    '6AP',
    'CP',
    'CE1',
    'CE2',
    'CM1',
    'CM2',
  ],
  college: ['1AC', '2AC', '3AC'],
}

export const CYCLES: readonly EducationCycle[] = [
  'maternelle',
  'primaire',
  'college',
]

export function cycleForLevel(level: string): EducationCycle | null {
  for (const cycle of CYCLES) {
    if (LEVELS_BY_CYCLE[cycle].includes(level)) return cycle
  }
  return null
}