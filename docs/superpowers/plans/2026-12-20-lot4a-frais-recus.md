# Lot 4a — Frais et reçus (web/backend)

**Goal:** Permettre au comptable (et à la direction) de facturer les élèves (frais), d'enregistrer des paiements sur place (espèces, chèque, virement), d'émettre des reçus numérotés de façon séquentielle et de suivre les impayés, avec journal de paiements immuable et isolation RLS.

**Architecture:** Nouvelles tables dans `public` avec `school_id` et RLS ; séquence de reçus par école/année (fonction SQL atomique) ; statut des factures recalculé par trigger à chaque paiement ; fonctions serveur réservées direction/comptable. Interface Next.js localisée FR/AR sous `/[locale]/schools/[schoolId]`.

**Tech Stack:** PostgreSQL/Supabase (RLS, triggers, RPC), Next.js 16, TypeScript, Vitest.

**Spec:** `docs/superpowers/specs/CRM multi-écoles document de conception.md` (rôle comptable : « Frais, échéances, reçus, impayés » ; tables `invoices`, `payments`).

## Hypothèses explicites

- Pas de paiement en ligne en v1 (hors périmètre spec) : les paiements sont saisis par le personnel après encaissement sur place. Aucun webhook PSP, donc pas de clé d'idempotence en v1 (formulaire à entrée unique, état `pending` de `useActionState`) ; l'idempotence stricte redeviendra obligatoire pour tout webhook PSP (lot ultérieur).
- Facture = un frais par élève (libellé + montant + échéance optionnelle) ; pas de lignes de facture ni de rattachement à l'année scolaire en v1. Le barème configurable par niveau (spec : « chaque école règle ses frais ») est une amélioration ultérieure ; en v1, le comptable saisit libellé et montant librement.
- Paiement immuable : aucune modification ni suppression en v1 (droits RLS absents) ; le workflow d'annulation de paiement viendra plus tard. Un numéro de reçu peut présenter un trou en cas d'échec après allocation (acceptable en v1).
- Reçu = ligne de paiement avec numéro séquentiel par école et par année (`RC-AAAA-00001`) ; le reçu imprimable est une amélioration ultérieure.
- Montants en `numeric(10,2)`, validés depuis des chaînes décimales (jamais de flottants) ; aucun PAN/CVV nulle part.

## Contraintes globales

- RLS activée partout, refus par défaut ; toute table porte `school_id uuid not null`.
- Matrice d'accès : écriture factures = `direction` + `comptable` (modification limitée aux colonnes `label`, `amount`, `due_date` par GRANT niveau colonne) ; écriture paiements = `direction` + `comptable`, insertion seule ; lecture factures = `direction`, `secretariat`, `comptable` + parent (`is_parent_of`) ; lecture paiements = `direction`, `comptable` + parent (via la facture) ; `receipt_sequences` sans aucune politique (accès via fonction `security definer` uniquement).
- Un parent ne voit que les factures/paiements de ses propres enfants ; une école ne voit jamais les données d'une autre.
- `service_role` reste côté serveur ; aucun texte d'interface en dur (FR/AR dans `messages/`).
- Leçons des lots précédents : vérifier l'authentification AVANT toute requête table ; `export const instant = false` ; pas d'embed PostgREST sans FK directe ; RPC `security definer` avec contournement explicite `service_role` si la lib serveur les appelle.

## Tâches

### Tâche 1 — Factures (frais)
- [x] Créer `tests/invoices.test.ts` (rouge) : création par le comptable ; montants invalides (`0`, négatif, > 2 décimales, texte) refusés ; élève d'une autre école refusé ; la direction peut aussi créer ; secrétariat en lecture seule ; correction d'une facture par le comptable ; statut non modifiable directement (GRANT colonne) ; facture introuvable refusée ; parent ne voit que les factures de ses enfants ; école B invisible.
- [x] Migration `supabase/migrations/0011_invoices.sql` : table `invoices` (`student_id`, `label`, `amount numeric(10,2)` > 0, `due_date`, `status 'unpaid'|'partial'|'paid'` défaut `unpaid`, `created_by`), FK `(student_id, school_id)` → `students`, RLS selon la matrice, `grant update (label, amount, due_date)` niveau colonne. Pas de politique de suppression en v1-task 1 (la suppression d'une facture non soldée arrive en task 2, quand `payments` existe).
- [x] `lib/server/invoices.ts` : `createInvoice` et `updateInvoice` (montant validé en chaîne décimale) ; helper partagé `assertStudentInSchool` déplacé vers `lib/server/admin.ts` (réutilisé par `bulletins.ts`).
- [x] Appliquer la migration (`node scripts/apply-migration.mjs`) et lancer les tests (vert — 95/95).
- [x] Commit `feat: invoices and RLS`.

### Tâche 2 — Paiements et reçus
- [x] Créer `tests/payments.test.ts` (rouge) : enregistrement par le comptable avec reçu `RC-AAAA-00001` séquentiel par école/année ; statut recalculé (`partial` puis `paid`) ; dépassement de facture → `paid` ; moyen de paiement et montant invalides refusés ; facture d'une autre école refusée ; journal immuable (update/delete refusés) ; secrétariat en lecture seule ; parent voit les paiements de ses enfants ; école B invisible ; séquences indépendantes par école ; suppression d'une facture non soldée OK, facture payée protégée (RLS DELETE silencieuse : la ligne survit).
- [x] Migration `supabase/migrations/0012_payments.sql` : `receipt_sequences` (`school_id`, `year`, `last_no`, PK `(school_id, year)`, aucune politique RLS), `payments` (`invoice_id`, `amount` > 0, `method 'cash'|'check'|'transfer'`, `reference`, `paid_on`, `receipt_no`, `recorded_by`, unique `(school_id, receipt_no)`), FK `(invoice_id, school_id)` → `invoices`, RPC `next_receipt_number(p_school, p_year)` (security definer, upsert atomique, exécuté par `service_role` uniquement), triggers de recalcul du statut (après insertion de paiement ; avant modification du montant d'une facture), RLS selon la matrice (aucune politique update/delete : insertions seules) + politique `invoices_delete_unpaid`.
- [x] `lib/server/payments.ts` : `recordPayment(callerId, schoolId, input)` → `{ paymentId, receiptNo }` (numéro alloué avant l'insertion, même transaction applicative).
- [x] Appliquer et lancer les tests (vert — 106/106).
- [x] Commit `feat: payments, receipts and invoice status`.

### Tâche 3 — Interface web facturation
- [x] `app/[locale]/schools/[schoolId]/` : étendre la coque (nav : Factures, Paiements) et créer les pages `invoices/` (formulaire de création + liste avec badges de statut + détail via `?view=<id>` : historique des paiements, solde, reçus) et `payments/` (formulaire d'enregistrement avec sélection d'une facture non soldée + journal des reçus), formulaires via Server Actions et messages FR/AR complétés. L'édition d'une facture en interface est une amélioration ultérieure (supportée par la lib).
- [x] Étendre `actions.ts` (`createInvoiceAction`, `recordPaymentAction`) et `KNOWN_ERRORS` (`invoice_not_found`).
- [x] Vérifier `vitest` (106), `eslint`, `tsc --noEmit`, `npm run build`.
- [x] Commit `feat: web admin for invoices and payments`.

### Tâche 4 — Vérification finale
- [x] Vérifier à l'écran `/fr/schools` et `/ar/schools` et les pages école (LTR/RTL), puis résumé. (7/7 vérifications Lot 4a + 5/5 régression sur les pages existantes, build de production, session direction réelle.)