# Lot 15 — Nommer un admin d'école depuis la console plateforme

**Goal** : combler le blocage d'onboarding — l'éditeur (admin plateforme) peut créer des écoles mais **pas y nommer le premier direction** (œuf-vs-poule : la RLS `memberships_insert_direction` et `inviteMember` exigent un direction existant ; l'admin plateforme n'est pas couvert). Ce lot permet à l'éditeur d'affecter le personnel (direction d'abord) d'une école depuis la console.

**Approche retenue (sécurité + audit)** : politique RLS `memberships_insert_platform_admin` — l'insertion de membership se fait via la **session** de l'admin plateforme (pas service_role), donc :
- le contrôle est appliqué **au niveau base** (RLS), pas seulement dans la lib ;
- le trigger `memberships_audit` attribue **l'acteur** (`auth.uid()` = l'admin plateforme) — contrairement à un insert service_role (acteur nul).

Le rôle est restreint au **staff** (`direction`, `secretariat`, `comptable`, `enseignant`) dans la politique — les memberships `parent`/`eleve` gardent leurs flux dédiés (inscriptions/tuteurs).

**Hypothèses explicites**

- Seule l'**insertion** est ouverte à l'éditeur (nommer un admin). La révocation/changement de rôle reste direction-only (lot 9) — étendre à l'éditeur = lot ultérieur si besoin.
- L'email est résolu via `getOrInviteUser` (service_role, auth.admin) — création/invitation du compte si inexistant, comme `inviteMember`.
- Un membre déjà présent avec ce rôle = no-op (upsert `ignoreDuplicates`).
- Pas de nouvelle table ; une seule politique RLS.

## Tâches

### Tâche 1 — Migration
- [x] `0023_platform_admin_memberships.sql` : politique `memberships_insert_platform_admin` (insert, `is_platform_admin()` AND rôle ∈ staff). Appliquée via `scripts/apply-migration.mjs`.

### Tâche 2 — Lib + action
- [x] `lib/server/platform.ts` : `assignSchoolRole(supabase, schoolId, email, role)` — gate `is_platform_admin()` (RPC session), validation email/rôle, `getOrInviteUser`, insert membership **via la session client** (RLS + audit attribué).
- [x] `platform/actions.ts` : `assignSchoolRoleAction` ; KNOWN_ERRORS existants couvrent `forbidden`/`invalid` ; succès `adminAssigned`.

### Tâche 3 — UI console
- [x] Panneau de détail → « Gérer l'école » : section **Abonnement** (existante) + section **Personnel** (email + rôle + « Ajouter le membre »).
- [x] Bouton de ligne « Gérer l'abonnement » → « Gérer » (`table.manageAction`).
- [x] i18n FR/AR : `detail.title`, `staff.*`, `table.manageAction`, `success.adminAssigned`.

### Tâche 4 — Tests & vérification
- [x] `tests/platform.test.ts` étendu (+5, **11/11**) : admin plateforme affecte un direction (membership créée, rôle ok) ; le direction affecté accède à son école (RLS) ; non-admin → `forbidden` ; email/rôle invalides → `invalid` ; ré-affectation = no-op.
- [x] `npx tsc --noEmit` ✓ · `npm run lint` 0 ✓ · `npm run build` exit 0 ✓ · `platform.test.ts` 11/11 ✓.
- [ ] Commit + push.

## Découverte technique (importante)

**`upsert` (ON CONFLICT) casse le `WITH CHECK` RLS** sur ce projet Supabase hébergé : un `INSERT ... ON CONFLICT DO NOTHING/UPDATE` sur une **ligne fraîche** est rejeté « new row violates row-level security policy », alors que l'**insert simple** sur la même ligne est correctement autorisé par la politique. Diagnostic empirique (`_tmp_diag`, supprimé) : plain insert OK · upsert ignoreDuplicates KO · upsert default KO · plain dup → `23505`.

**Conséquence** : la lib utilise un **insert simple** + capture du `23505` (unique violation) pour l'idempotence (ré-affectation = no-op), au lieu de `upsert ignoreDuplicates`. À kept-in-mind pour tout futur insert sous RLS via PostgREST.

## Débloque

L'éditeur onboard une école de bout en bout : créer → nommer son direction → (le direction gère le reste via le personnel, lot 9). Fini l'école « fantôme » sans admin.