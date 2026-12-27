# Lot 4b — Abonnements et import Excel

**Goal:** Permettre au super-admin plateforme de gérer les abonnements des écoles depuis une première console web, et au secrétariat d'importer des élèves depuis un fichier CSV exporté d'Excel, avec isolation RLS et validation serveur à chaque étape.

**Architecture:** Table `subscriptions` (une ligne par école, upsert) + RPC `set_subscription` (mot de passe unique validé, `is_platform_admin`) ; politique de lecture plateforme sur `schools` ; console plateforme Next.js localisée FR/AR sous `/[locale]/platform` ; parseur CSV pur en TypeScript + lib serveur d'import réutilisant `createStudent`.

**Tech Stack:** PostgreSQL/Supabase (RLS, RPC), Next.js 16, TypeScript, Vitest.

**Spec:** `docs/superpowers/specs/CRM multi-écoles document de conception.md` (super-admin : « gérer les abonnements » ; lot 4 : « import Excel »).

## Hypothèses explicites

- Abonnement = **une ligne par école** (upsert par `school_id`), pas d'historique en v1 ; le forfait est un texte libre ; aucun montant n'est facturé automatiquement (paiement du SaaS hors produit) ; **pas de suspension automatique** en cas d'expiration — le super-admin suspend manuellement via `set_school_status` (existant).
- La console plateforme est la **première interface web du super-admin** (le lot 1 n'avait que des RPC) : liste des écoles avec statuts et abonnements, création d'école, suspension/réactivation, gestion d'abonnement.
- « Import Excel » v1 = **CSV** (export natif d'Excel), séparateur `;` ou `,` détecté, encodage UTF-8 (BOM géré), aucune dépendance npm ajoutée ; le parsing XLSX natif est une amélioration ultérieure.
- Import v1 = **élèves uniquement** (pas de responsables — via l'interface existante) ; chaque ligne valide appelle `createStudent` (collège → compte + invitation auth ; limite de rate limit auth sur les gros imports collège, à documenter à l'écran).
- Flux en **deux temps** : analyse (aperçu, aucune écriture) puis confirmation (revalidation serveur intégrale du payload client, jamais confiance aveugle).
- Plafonds : 200 lignes par fichier, taille de fichier ≤ 1 Mo (limite par défaut des server actions).
- Doublons **dans le fichier** (même nom + prénom + date de naissance + niveau) : la seconde ligne est signalée `duplicate_row`. Pas de détection de doublons avec la base en v1 (pas de contrainte dédiée).

## Contraintes globales

- RLS activée partout, refus par défaut ; toute table liée à une école porte `school_id`/école de rattachement.
- Écritures plateforme uniquement via RPC `security definer` vérifiant `is_platform_admin()` (motif du lot 1) ; `platform_admins` reste sans accès pour `authenticated`.
- Montants en `numeric(10,2)` transmis en chaînes décimales (jamais de flottants).
- Un parent/élève/école ne voit jamais les abonnements ni les écoles d'autrui ; la console plateforme est réservée aux super-admins (page : `notFound` sinon).
- `service_role` strictement côté serveur ; aucun texte d'interface en dur (FR/AR dans `messages/`).
- Leçons des lots précédents : auth vérifiée AVANT toute requête table ; `export const instant = false` ; pas d'embed PostgREST sans FK directe ; RPC `security definer` avec contournement `service_role` explicite si appelée par la lib serveur.

## Tâches

### Tâche 1 — Abonnements (base)
- [x] Créer `tests/subscriptions.test.ts` (rouge) : le super-admin définit puis remplace l'abonnement d'une école ; abonnements invalides refusés (`invalid_subscription` : forfait vide, dates incohérentes, montant ≤ 0) ; école inconnue (`school_not_found`) ; la direction d'une école ne gère pas les abonnements (`forbidden`, select/vide, insert refusé) ; le super-admin voit toutes les écoles (nouvelle politique), les directions ne voient que la leur ; un anonyme ne voit rien.
- [x] Migration `supabase/migrations/0013_subscriptions.sql` : table `subscriptions` (`school_id` PK → `schools`, `plan` non vide, `starts_on`, `ends_on` ≥ `starts_on`, `amount numeric(10,2)` > 0 si présent, `notes`, `created_at`, `updated_at` + trigger `touch_updated_at` réutilisé), RLS : select uniquement via politique `is_platform_admin()` (écriture : RPC seulement), politique additive `schools_select_platform` sur `schools`, RPC `set_subscription(p_school, p_plan, p_starts_on, p_ends_on, p_amount, p_notes)` (upsert, exécuté par `authenticated`, validations internes).
- [x] Appliquer la migration (`node scripts/apply-migration.mjs`) et lancer les tests (vert — 112/112).
- [x] Commit `feat: school subscriptions`.

### Tâche 2 — Console plateforme (web)
- [x] `app/[locale]/platform/` : page (garde `is_platform_admin` via RPC, `notFound` sinon ; liste des écoles avec statut + abonnement, création d'école, suspension/réactivation, formulaire d'abonnement) + `actions.ts` (`createSchoolAction`, `setSchoolStatusAction`, `setSubscriptionAction` — RPC existantes et `set_subscription`, `revalidatePath` plateforme). Le montant d'abonnement est validé via `parseAmount` (chaîne décimale).
- [x] Lien « Console plateforme » sur `/[locale]/schools` pour les super-admins (RPC `is_platform_admin`).
- [x] Messages FR/AR : section `platform` (titres, statuts, formulaires, erreurs `invalid_name`/`invalid_status`/`invalid_subscription`/`school_not_found`, succès) ; fusion avec `admin.errors` pour les codes génériques.
- [x] Vérifier `vitest` (112), `eslint`, `tsc --noEmit`, `npm run build`.
- [x] Commit `feat: platform admin console`.

### Tâche 3 — Import CSV (libs)
- [x] `lib/import.ts` (pur, sans DB) : colonnes attendues (`last_name, first_name, birth_date, cycle, level, email`), détection du séparateur, BOM, parsing CSV avec guillemets, validation par ligne (noms requis, cycle/niveau valides via `LEVELS_BY_CYCLE` — niveaux primaires du système : 1AP–6AP, niveau normalisé en majuscules, date de naissance, e-mail : requis+format au collège, interdit au primaire), doublons dans le fichier, plafonds (200 lignes, en-têtes, fichier vide) ; `validateStudentPayload`/`validateImportRows` pour revalidater le payload client ; types partagés (`StudentRowPayload`, `ParsedRow`, `ImportRowResult`, états d'import).
- [x] `lib/server/import-students.ts` : `importStudents(callerId, schoolId, rows)` — contrôle staff une fois (direction/secrétariat), revalidation de chaque ligne, puis `createStudent` séquentiellement ; résultats par ligne (codes mappés).
- [x] Créer `tests/import.test.ts` : parsing pur (séparateurs, BOM, guillemets, en-têtes dans le désordre, erreurs fichier) ; validation par ligne (tous les codes) ; intégration : import de 2 élèves primaires créés, secrétariat autorisé, enseignant refusé (`forbidden`), ligne collège avec e-mail existant → compte + rôle `eleve`, ligne invalide → erreur par ligne sans création. (14/14 — le rate limit d'auth du projet hébergé interdit les runs complets rapprochés ; les fichiers sont lancés isolément.)
- [x] Commit `feat: csv student import`.

### Tâche 4 — Import web (secrétariat)
- [x] `app/[locale]/schools/[schoolId]/import/` : page (rappel du format attendu, colonnes documentées FR/AR) + `import-form.tsx` (composant client : fichier → analyse → aperçu des lignes valides/en erreur → confirmation → résultats par ligne) ; nav « Import » ajoutée à la coque.
- [x] Étendre `actions.ts` (`parseImportAction`, `confirmImportAction` — état d'import dédié `ImportState`, revalidation serveur du payload via `validateImportRows`, `importStudents`, `revalidatePath` import, plafond 1 Mo).
- [x] Messages FR/AR : section `import` (format, colonnes, analyse, aperçu, import, résultats) + erreurs `invalid_headers`, `file_too_large`, `empty_file`, `duplicate_row`.
- [x] Vérifier `eslint`, `tsc --noEmit`, `npm run build` + vérification live (8/8 : console plateforme FR/AR + isolement non-admin, page import FR/AR, redirections anonymes).
- [x] Commit `feat: web admin for student import`.

### Tâche 5 — Vérification finale
- [x] Vérifier à l'écran `/fr/platform`, `/ar/platform` et les pages école (LTR/RTL, import inclus), puis résumé. (Suite complète 126/126 après récupération du quota d'auth — contrainte documentée dans le README ; vérification live 8/8 : console plateforme FR/AR + isolement non-admin + lien `/schools`, page import FR/AR, redirections anonymes ; `eslint`, `tsc --noEmit`, `npm run build` verts.)