# Lot 5b — Réglages école : logo et couleurs

**Goal:** permettre à la direction de régler le logo et la couleur primaire de son école (white label), avec des fichiers séparés par école dans Supabase Storage et les mêmes règles d'accès que les données ; brancher enfin les colonnes `schools.logo_url` / `primary_color` (déjà consommées par l'app mobile).

**Architecture:** bucket `school-assets` (lecture publique — les logos sont des assets de marque publics ; écriture réservée à la direction de l'école via RLS `storage.objects`, chemin `{school_id}/logo`) ; lib serveur d'upload + mise à jour du profil ; page réglages web (direction uniquement).

**Tech Stack:** PostgreSQL/Supabase (RLS, Storage), Next.js 16, TypeScript, Vitest.

**Spec:** « Chaque école règle son logo, ses couleurs » ; « Fichiers séparés par école, avec les mêmes règles d'accès ».

## Hypothèses explicites

- Bucket `school-assets` en **lecture publique** (logos affichables avant authentification, ex. écran de connexion mobile) ; la règle « mêmes règles d'accès » stricte s'appliquera aux fichiers **privés** (futur lot documents).
- Un seul logo par école : clé fixe `{school_id}/logo` (upsert, sans extension — le content-type est stocké avec l'objet) ; `logo_url` = URL publique + paramètre de cache-busting `?v=<horodatage>` à chaque upload.
- Écriture (upload/remplacement/suppression) : **direction** uniquement, sur le préfixe de chemin de son école (`storage.foldername(name))[1]` = `school_id`) ; secrétariat/enseignants/parents/élèves : aucune écriture.
- Formats acceptés : PNG/JPEG/WEBP, ≤ 1 Mo (limite de body des server actions de toute façon) ; `file_size_limit` + `allowed_mime_types` durcis au niveau du bucket.
- Couleur : hex `#RRGGBB` validée ; nom d'école modifiable (grants colonnes existants).
- Réglages **web uniquement** (la direction gère depuis le web ; l'app mobile consomme les valeurs — déjà implémenté).
- « Niveaux/frais/barème par école » : hors périmètre (gros feature, lot ultérieur).

## Contraintes globales

- RLS activée partout, refus par défaut ; politiques `storage.objects` limitées au bucket `school-assets` et au préfixe de l'école.
- Upload via `service_role` côté serveur **après** contrôle `direction` (la lib valide type/taille) ; les politiques storage restent la Ceinture+Bretelles (uploads clients directs futurs).
- `service_role` strictement côté serveur ; messages FR/AR ; montants/couleurs validés avant écriture.
- Leçons des lots précédents : auth avant requête ; `instant = false` ; pas d'embed sans FK directe ; rate limit d'auth → runs de tests espacés/isolés.

## Tâches

### Tâche 1 — Bucket et RLS storage
- [x] Créer `tests/school_storage.test.ts` (rouge) : la direction téléverse le logo de son école (chemin `{school_id}/...`) et le lit publiquement (URL publique) ; remplacement (upsert) et suppression via `service_role` (mécanisme de la lib) ; secrétariat refusé ; direction d'une autre école refusée ; anonyme refusé.
- [x] Migration `supabase/migrations/0015_school_assets.sql` : bucket `school-assets` (public, `file_size_limit` 1 Mo, `allowed_mime_types` png/jpeg/webp, `on conflict do nothing`) + politiques `storage.objects` insert/update/delete : `bucket_id = 'school-assets'` et `has_role(((storage.foldername(name))[1])::uuid, ['direction'])`.
- [x] Appliquer la migration et lancer les tests (vert — 7/7).
- [x] Commit `feat: school assets bucket and storage RLS`.
- **Bizarrerie plateforme constatée** : les mutations *utilisateur* (upsert/remove) via l'API Storage échouent ou ne font rien sur cette version hébergée, alors que la simulation SQL (rôle `authenticated` + claims + GUC `storage.allow_delete_query`) prouve que les politiques RLS sont correctes, et que les opérations `service_role` (insert/upsert/remove) fonctionnent toutes. `service_role` contourne la RLS par conception (`rolbypassrls`). **Conséquence assumée : la lib serveur upload/supprime via `service_role` après contrôle du rôle direction** (les politiques RLS restent la ceinture de sécurité pour les INSERT utilisateur et tout upload client futur). Ne pas compté sur l'upsert/remove utilisateur côté client.
- Note : le trigger `storage.protect_delete()` exige le GUC `storage.allow_delete_query` pour tout DELETE sur `storage.objects` — posé par l'API Storage ; toute suppression SQL directe hors API échouera (par conception Supabase).

### Tâche 2 — Lib serveur réglages
- [x] `lib/server/school_settings.ts` : `uploadSchoolLogo(callerId, schoolId, {bytes, contentType})` — contrôle direction, validation type/taille (`MAX_LOGO_SIZE` exporté), upload service_role (clé `{schoolId}/logo`, upsert, content-type), mise à jour `schools.logo_url` (URL publique + cache-busting `?v=`) ; `updateSchoolProfile(callerId, schoolId, {name?, primaryColor?})` — contrôle direction, validations (nom non vide, hex `#RRGGBB` normalisé minuscules, chaîne vide = reset null).
- [x] Créer `tests/school_settings.test.ts` (9 tests) : upload direction OK (objet présent via download, `logo_url` renseigné) ; remplacement via URL publique + cache-busting (le download API peut servir une copie cachée d'un chemin téléchargé auparavant) ; secrétariat et autre école `forbidden` ; type/vide `invalid_file` ; > 1 Mo `file_too_large` ; profile : nom/couleur enregistrés, reset couleur, validations `invalid`.
- [x] Commit `feat: school settings server lib`.

### Tâche 3 — Interface web réglages
- [x] Coque : onglet « Réglages » visible pour la direction uniquement (push conditionnel) ; page `/[locale]/schools/[schoolId]/settings/` (garde direction, `notFound` sinon) : nom, couleur (sélecteur natif), logo (aperçu `next/image` + `remotePatterns` Supabase dans next.config, upload fichier), messages FR/AR.
- [x] Actions : `updateSchoolProfileAction`, `uploadSchoolLogoAction` (File → bytes → lib, pré-contôles taille/type) ; `KNOWN_ERRORS` + messages (`invalid_file`, `file_too_large`).
- [x] Vérifier `vitest` (148/148), `eslint`, `tsc --noEmit`, `npm run build`. Au passage : `mobile/**` ignoré par eslint.config (les artefacts de build Flutter — bundles JS générés — partaient lintés par eslint) ; correctifs strict-null dans les tests storage/settings.
- [x] Commit `feat: school settings web UI`.

### Tâche 4 — Vérification finale
- [x] Vérifier à l'écran (6/6 : page settings direction FR/AR avec sélecteur couleur + upload fichier, onglet nav direction uniquement, secrétariat 404 + pas de lien nav, redirection anonyme), puis résumé.