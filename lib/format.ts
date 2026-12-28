/**
 * Formatage des montants — dirham marocain (MAD).
 *
 * Utilisé partout où un montant est AFFICHÉ (factures, paiements, reçus,
 * abonnements). Les champs de saisie gardent la valeur brute (nombre), pour
 * que l'édition reste possible ; seul l'affichage est formaté.
 *
 * Format : chiffres occidentaux + séparateur de milliers (espace fine
 * insécable) + virgule décimale + mention « MAD » — ex. `1 200,00 MAD`.
 */
const amountFormatter = new Intl.NumberFormat('fr-FR', {
  minimumFractionDigits: 2,
  maximumFractionDigits: 2,
})

export const CURRENCY_SUFFIX = 'MAD'

export function formatMAD(
  value: number | string | null | undefined,
): string {
  if (value == null || value === '') return '—'
  const parsed = typeof value === 'number' ? value : Number(value)
  if (!Number.isFinite(parsed)) return '—'
  return `${amountFormatter.format(parsed)} ${CURRENCY_SUFFIX}`
}