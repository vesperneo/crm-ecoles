# Lot 5a — Conformité technique (journal d'audit + sauvegardes)

**Goal:** couvrir les exigences techniques de la section « Sécurité et conformité » de la spec encore ouvertes : journaliser les actions sensibles (notes, paiements, suppressions) dans un journal immuable, et formaliser le runbook sauvegardes/restauration.

**Architecture:** triggers SQL `security definer` existants étendus vers `audit_log` (table déjà append-only, lecture direction uniquement) ; runbook opérationnel dans `docs/operations/`.

**Tech Stack:** PostgreSQL/Supabase (RLS, triggers), Vitest.

**Spec:** « Journal des actions sensibles (notes, paiements, suppressions) » ; « Sauvegardes quotidiennes et restauration testée ».

## Périmètre et reports explicites

- « Fichiers séparés par école » (storage logo/couleurs par école) → lot 5b (buckets + page réglages école).
- « Charge, pilote, publication » → opérationnel (environnement dédié, écoles pilotes, démarches CNDP/contrats) — hors de portée technique de cette tranche.
- Application Flutter (lot 3b) → SDK à installer, inchangé.

## Hypothèses explicites

- Vocabulaire d'actions descriptif : `grade.recorded`, `payment.recorded`, `invoice.deleted`, `student.deleted` (les changements de `memberships` gardent leur vocabulaire existant `insert`/`update`/`delete`).
- Acteur des événements d'insertion = `recorded_by` de la ligne (les libs passent par `service_role`, où `auth.uid()` est nul) ; acteur des suppressions = `auth.uid()` (utilisateur auteur de la suppression ; nul si suppression technique).
- Pas de journalisation des modifications de notes en v1 : aucune fonction de modification de note n'existe encore (sera à câbler avec l'édition).
- La suppression en cascade d'un élève journalise aussi ses factures cascadées (`invoice.deleted`) — complétude d'audit acceptée.
- Runbook honnête sur l'état actuel : projet hébergé sans mot de passe DB ni PITR garanti — options documentées (plan Supabase, export périodique dès qu'une connexion DB sera disponible), procédure de test de restauration trimestrielle, export par école (portabilité loi 09-08).

## Contraintes globales

- `audit_log` reste immuable côté application (aucun grant insert/update/delete pour `authenticated` ; seule la fonction `security definer` des triggers écrit).
- Lecture du journal : direction de l'école uniquement (politique existante, inchangée).
- RLS activée partout, refus par défaut ; `service_role` strictement côté serveur.
- Leçons des lots précédents : tests d'intégration contre le projet hébergé (rate limit d'auth → runs espacés/isolés), migrations incrémentales jamais destructives.

## Tâches

### Tâche 1 — Journal des actions sensibles
- [x] Créer `tests/audit.test.ts` (rouge) : saisie d'une note journalisée (`grade.recorded`, acteur = enseignant auteur) ; paiement journalisé (`payment.recorded`, acteur = comptable) ; suppression d'une facture non soldée journalisée (`invoice.deleted`, acteur = direction) ; suppression d'un élève journalisée (`student.deleted`) ; journal en lecture seule pour `authenticated` (update/delete refusés) ; journal réservé à la direction (secrétariat/enseignant voient rien ; la direction de B ne voit que les lignes de B — ses propres changements de `memberships` sont journalisés).
- [x] Migration `supabase/migrations/0014_audit_sensitive.sql` : fonction trigger générique `log_sensitive_action()` (security definer) + triggers `after insert` sur `grades` et `payments` (acteur = `recorded_by`), `after delete` sur `invoices` et `students` (acteur = `auth.uid()`).
- [x] Appliquer la migration (`node scripts/apply-migration.mjs`) et lancer les tests (vert — 6/6 + 48/48 sur les fichiers impactés).
- [x] Commit `feat: sensitive action audit log`.

### Tâche 2 — Runbook sauvegardes et restauration
- [x] Rédiger `docs/operations/sauvegardes-et-restauration.md` (dossier `docs/` non suivi par git, comme les plans) : état actuel (hébergement, ce qui est garanti ou non), options de sauvegarde (plan Supabase/PITR, export via connexion DB dès disponibilité, exports SQL par école), procédure de restauration et test de restauration trimestriel, export des données par école (portabilité CNDP loi 09-08), responsables et fréquence.
- [x] Commit — aucun code concerné ; document dans `docs/` (non suivi).

### Tâche 3 — Vérification finale
- [x] Suite complète verte (**132/132**, 17 fichiers), `eslint`, `tsc --noEmit`, `npm run build` verts. Fiabilisation au passage : `tests/helpers.ts` rejoue les appels d'auth en cas de rate limit (backoff 5/15/30 s) et `vitest.config.ts` élargit hook/test timeouts (commit `chore: retry auth calls on rate limit and widen test timeouts`).