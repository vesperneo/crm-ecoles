# Lot 4c — Comptabilité : annulation, reçus imprimables, édition facture

**Goal:** compléter le module « frais et reçus » pour un usage quotidien en pilote : paiements annulables (journal auditable, sans suppression), reçus imprimables avec l'identité de l'école, factures modifiables.

**Architecture:** annulation par colonnes sur `payments` (`voided_at`/`voided_by`/`void_reason` — le journal reste insertions seules, aucune suppression) ; le recalcul du statut facture exclut les paiements annulés ; l'annulation est journalisée dans `audit_log` ; page de reçu sous la coque école avec styles d'impression ; édition facture via la lib `updateInvoice` existante.

**Tech Stack:** PostgreSQL/Supabase (RLS, triggers, audit), Next.js 16, TypeScript, Vitest.

**Spec:** « Frais, reçus, impayés » (rôle comptable) ; « reçu après confirmation » ; journal immuable.

## Hypothèses explicites

- L'annulation est **unidirectionnelle** (pas de « dé-annulation » ; trigger DB `void_is_final`) : corriger = enregistrer le paiement correct. Standard comptable.
- Annulation réservée à `direction` + `comptable` (comme l'enregistrement) ; **motif obligatoire**.
- Paiement annulé : exclu du total/statut facture et des filtres « non soldé » ; reste au journal avec badge « Annulé » + motif ; son reçu reste accessible avec bandeau ANNULÉ.
- `grant update (voided_at, voided_by, void_reason)` sur `payments` : l'API directe ne peut pas altérer montant/moyen/date.
- Reçu : page `/[locale]/schools/[schoolId]/receipts/[paymentId]` (sous la coque ; l'accès est déterminé par la RLS des paiements) ; bouton d'impression (`window.print()`) ; styles d'impression masquant la coque et les boutons. **Reçu côté parent web reporté** (le parent n'a pas accès à la coque école ; mobile parent = lot ultérieur).
- Montant en toutes lettres sur le reçu : non retenu en v1 (amélioration).
- Édition facture : lib existante (`updateInvoice`, direction+comptable) ; UI sur la page détail facture, réservée direction+comptable.
- L'annulation n'émet pas de nouveau numéro de reçu (ce n'est pas une nouvelle écriture).

## Contraintes globales

- RLS activée partout, refus par défaut ; journal des paiements toujours insertions seules (l'annulation est une mise à jour de colonnes dédiées, contrôlée par GRANT colonnes + politique RLS).
- Toute écriture sensible journalisée (`audit_log`, action `payment.voided`).
- `service_role` strictement côté serveur ; messages FR/AR ; montants décimaux.
- Leçons des lots précédents : auth avant requête ; `instant = false` ; pas d'embed sans FK directe ; rate limit d'auth → runs espacés.

## Tâches

### Tâche 1 — Annulation de paiement (backend)
- [ ] Créer `tests/payments_void.test.ts` (rouge) : annulation par direction et comptable (colonnes posées, statut facture recalculé en excluant l'annulé, audit `payment.voided`) ; motif vide `invalid` ; déjà annulé `already_voided` ; secrétariat `forbidden` ; dé-annulation bloquée (`void_is_final`) ; montant non modifiable via l'API directe (GRANT colonnes).
- [ ] Migration `supabase/migrations/0016_payment_void.sql` : colonnes `voided_at`/`voided_by`/`void_reason` ; `grant update (voided_at, voided_by, void_reason)` ; politique update direction+comptable ; `payments_refresh_invoice` recréé en excluant `voided_at is not null` ; triggers : recalcul au update de `voided_at`, audit `payment.voided`, garde `void_is_final`.
- [ ] `lib/server/payments.ts` : `voidPayment(callerId, schoolId, paymentId, reason)` — contrôle direction+comptable, motif requis, paiement existant (`payment_not_found`), non annulé (`already_voided`).
- [ ] Appliquer la migration et lancer les tests (vert).
- [ ] Commit `feat: payment voiding`.

### Tâche 2 — Web comptabilité (annulation, reçus, édition)
- [x] **Accès comptable (correctif lot 4a)** : coque école ouverte au `comptable` ; nav segmentée par rôle (factures/paiements : direction+secrétariat+comptable ; scolaire/import : direction+secrétariat ; réglages : direction). Formulaires d'écriture (enregistrement, annulation, édition facture) affichés uniquement à direction+comptable ; le secrétariat conserve la lecture du journal.
- [x] Journal des paiements : chaque paiement en `<details>` (reçu, date, montant, badge/moyen) ; formulaire d'annulation (motif) pour les paiements non annulés ; motif + date d'annulation affichés pour les annulés ; lien reçu.
- [x] Page reçu `/[locale]/schools/[schoolId]/receipts/[paymentId]/` : identité école (logo, nom, couleur primaire), numéro de reçu, date, élève, montant, moyen, référence, libellé facture ; bandeau ANNULÉ + motif si annulé ; bouton Imprimer (`window.print()`) ; coque masquée à l'impression (`print:hidden`).
- [x] Liens vers le reçu : journal + détail facture (numéro cliquable, badge Annulé dans le tableau).
- [x] Édition facture : formulaire (libellé, montant, échéance) sur le détail, direction+comptable uniquement ; `updateInvoiceAction` ; total « payé » du détail exclut les paiements annulés.
- [x] Messages FR/AR : annulation (motif, badge, erreurs `already_voided`/`payment_not_found`), reçu (titre, champs, annulé, imprimer), édition facture.
- [x] Vérifier `vitest` (156/156), `eslint`, `tsc --noEmit`, `npm run build`.
- [x] Commit `feat: web accounting voids, receipts and invoice editing`.

### Tâche 3 — Vérification finale
- [x] Vérifier à l'écran (11/11 live : journal direction avec badge Annulé + motif + formulaire, reçu valide FR/RTL, reçu annulé avec bandeau, reçu AR/RTL, détail facture avec édition + liens reçus, secrétariat lecture seule + réglages 404, comptable accès facturation sans nav scolaire + réglages 404, redirection anonyme), puis résumé.