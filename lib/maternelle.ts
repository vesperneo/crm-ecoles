export type AcquisitionLevel = 'na' | 'eca' | 'a'

export const ACQUISITION_LEVELS: readonly AcquisitionLevel[] = ['na', 'eca', 'a']

export type DefaultCompetency = {
  domain: string
  label: string
}

/**
 * Default maternelle competency catalog (ADR lot 11, D3 « domaines standards »).
 * Seeded per school in lot 11b into `maternelle_competencies`; schools then
 * customize (add / rename / deactivate) their own catalog. Domains follow the
 * French maternelle learning areas — adjust per school.
 */
export const DEFAULT_MATERNELLE_COMPETENCIES: readonly DefaultCompetency[] = [
  { domain: 'Langage oral', label: 'Comprendre une consigne simple' },
  { domain: 'Langage oral', label: 'Exprimer ses besoins' },
  { domain: 'Langage oral', label: 'Participer à un échange oral' },
  { domain: 'Écriture', label: 'Reconnaître les lettres' },
  { domain: 'Écriture', label: 'Tenir correctement le crayon' },
  { domain: 'Écriture', label: 'Écrire son prénom' },
  { domain: 'Découverte du monde', label: "Se repérer dans l'espace" },
  { domain: 'Découverte du monde', label: 'Poser des questions sur le monde' },
  { domain: 'Motricité', label: 'Coordonner ses mouvements' },
  { domain: 'Motricité', label: 'Se déplacer (courir, sauter)' },
  { domain: 'Nombre', label: 'Compter les objets' },
  { domain: 'Nombre', label: 'Reconnaître les chiffres' },
]