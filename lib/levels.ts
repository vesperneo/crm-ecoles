export type EducationCycle = 'primaire' | 'college'

export const LEVELS_BY_CYCLE: Record<EducationCycle, readonly string[]> = {
  primaire: ['1AP', '2AP', '3AP', '4AP', '5AP', '6AP'],
  college: ['1AC', '2AC', '3AC'],
}

export const CYCLES: readonly EducationCycle[] = ['primaire', 'college']

export function cycleForLevel(level: string): EducationCycle | null {
  for (const cycle of CYCLES) {
    if (LEVELS_BY_CYCLE[cycle].includes(level)) return cycle
  }
  return null
}
