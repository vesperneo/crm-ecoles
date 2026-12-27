# Socle multi-écoles Implementation Plan

> **For agentic workers:** REQUIRED SUB-SKILL: Use superpowers:subagent-driven-development or superpowers:executing-plans to implement this plan task-by-task. Steps use checkbox (`- [x]`) syntax for tracking.

**Goal:** Plusieurs écoles partagent une base, avec rôles, connexion web et isolation prouvée par des tests.

**Architecture:** Une base PostgreSQL (Supabase) où chaque ligne d'école porte un `school_id`, protégée par Row Level Security. Next.js pour le web. Les opérations sensibles passent par des fonctions SQL ou des actions serveur.

**Tech Stack:** Next.js (TypeScript), Supabase, Vitest, `@supabase/supabase-js`, `@supabase/ssr`.

**Spec:** https://claude.ai/artifact/PLw7CccF4zNn6XZ3qvHtmh (« CRM multi-écoles : document de conception »)

## Les 5 lots

| Lot | Contenu |
|---|---|
| **1 (ce plan)** | Écoles, rôles, sécurité, connexion, super-admin |
| 2 | Élèves, familles, classes, admissions |
| 3 | Absences, notes, devoirs, application Flutter |
| 4 | Frais, reçus, abonnements, import Excel |
| 5 | Conformité, charge, pilote, publication |

Chaque lot suivant aura son propre plan.

## Global Constraints

- RLS activée sur toutes les tables, refus par défaut.
- Toute table liée à une école porte `school_id uuid not null`.
- Un utilisateur peut appartenir à plusieurs écoles.
- Rôles : `direction`, `secretariat`, `comptable`, `enseignant`, `parent`, `eleve`. Le super-admin est à part (`platform_admins`).
- Comptes élèves : collège uniquement. La règle par niveau est appliquée au lot 2, qui crée les élèves.
- Interface en français et en arabe (droite à gauche) : aucun texte en dur, tout dans `messages/fr.json` et `messages/ar.json`.
- La clé `service_role` n'est jamais envoyée au navigateur.

## Review Focus

1. École suspendue avec un utilisateur déjà connecté : plus aucun accès (tâche 3).
2. La direction tente de réactiver son école ou de se faire super-admin : refus (tâche 3).
3. Suppression du dernier compte `direction` d'une école : refus (tâche 4).
4. Invitation d'un e-mail qui existe déjà dans une autre école : un seul compte, deux rattachements (tâche 4).
5. Utilisateur sans aucune école : message clair, pas de page d'erreur (tâche 5).

---

### Task 1: Projet et outillage de test

**Files:**
- Create: projet Next.js à la racine, `supabase/config.toml`, `tests/helpers.ts`, `tests/smoke.test.ts`

**Interfaces:**
- Produces: `admin: SupabaseClient` (clé service) ; `createUser(email: string): Promise<{ id: string; client: SupabaseClient }>` (client connecté avec la clé anonyme) ; `createSchool(name: string): Promise<string>` ; `addMember(schoolId: string, userId: string, role: Role): Promise<void>`

- [x] **Step 1: Initialiser** : `npx create-next-app@latest . --ts --app`, `npm i @supabase/supabase-js @supabase/ssr`, `npm i -D vitest supabase`, `npx supabase init && npx supabase start` (Docker requis). Si le dossier `docs/` bloque la création, le déplacer le temps de la commande.
- [x] **Step 2: Écrire le test**

```ts
test('un utilisateur de test se connecte', async () => {
  const u = await createUser(`a-${crypto.randomUUID()}@test.ma`)
  const { data } = await u.client.auth.getUser()
  expect(data.user?.id).toBe(u.id)
})
```

- [x] **Step 3: Lancer** `npx vitest run` : échec, `createUser` n'existe pas.
- [x] **Step 4: Écrire `tests/helpers.ts`** avec les signatures ci-dessus, clés lues dans `.env.test`.
- [x] **Step 5: Relancer** : succès.
- [x] **Step 6: Commit** `chore: init project and test harness`

### Task 2: Écoles, rattachements et isolation

**Files:**
- Create: `supabase/migrations/0001_schools.sql`, `tests/isolation.test.ts`

**Interfaces:**
- Produces: `schools(id, name, logo_url, primary_color, status 'active'|'suspended', created_at)` ; `memberships(id, school_id, user_id, role member_role, unique(school_id,user_id,role))` ; `has_role(p_school uuid, p_roles member_role[]) returns boolean` ; `is_member(p_school uuid) returns boolean`

- [x] **Step 1: Écrire les tests** (A et B : deux écoles ; `dirA` : direction de A)

```ts
test('la direction de A ne voit que A', async () => {
  const { data } = await dirA.client.from('schools').select('id')
  expect(data).toEqual([{ id: A }])
})
test('la direction de A ne modifie pas B', async () => {
  const { data } = await dirA.client.from('schools')
    .update({ name: 'x' }).eq('id', B).select()
  expect(data).toEqual([])
})
test('la direction de A ne s’ajoute pas à B', async () => {
  const { error } = await dirA.client.from('memberships')
    .insert({ school_id: B, user_id: dirA.id, role: 'direction' })
  expect(error).not.toBeNull()
})
test('un anonyme ne voit rien', async () => {
  const { data } = await anon.from('schools').select('id')
  expect(data ?? []).toEqual([])
})
```

- [x] **Step 2: Lancer** `npx vitest run tests/isolation.test.ts` : échec, tables absentes.
- [x] **Step 3: Écrire la migration.** `has_role` et `is_member` en `security definer`, `stable`, `search_path = ''` (évite la récursion RLS) et filtrées sur `auth.uid()`. Lecture de `schools` : membres. Lecture de `memberships` : ses propres lignes, ou `direction` et `secretariat` de l'école. Écriture : `direction` de l'école. Sur `schools`, `authenticated` ne peut modifier que `name`, `logo_url`, `primary_color` (droits par colonne).
- [x] **Step 4: Appliquer et tester** : `npx supabase db reset && npx vitest run` : succès.
- [x] **Step 5: Commit** `feat: schools, memberships and RLS isolation`

### Task 3: Super-admin et suspension

**Files:**
- Create: `supabase/migrations/0002_platform.sql`, `tests/platform.test.ts`

**Interfaces:**
- Consumes: `has_role`, `is_member`
- Produces: `platform_admins(user_id)` ; `is_platform_admin() returns boolean` ; `create_school(p_name text) returns uuid` ; `set_school_status(p_school uuid, p_status text) returns void`

- [x] **Step 1: Écrire les tests**

```ts
test('une école suspendue coupe l’accès immédiatement', async () => {
  await root.client.rpc('set_school_status', { p_school: A, p_status: 'suspended' })
  const { data } = await dirA.client.from('memberships').select('id').eq('school_id', A)
  expect(data).toEqual([])
})
test('la direction ne réactive pas son école', async () => {
  const { error } = await dirA.client.rpc('set_school_status', { p_school: A, p_status: 'active' })
  expect(error).not.toBeNull()
})
test('personne ne s’ajoute aux super-admins', async () => {
  const { error } = await dirA.client.from('platform_admins').insert({ user_id: dirA.id })
  expect(error).not.toBeNull()
})
test('un non super-admin ne crée pas d’école', async () => {
  const { error } = await dirA.client.rpc('create_school', { p_name: 'x' })
  expect(error).not.toBeNull()
})
```

- [x] **Step 2: Lancer** : échec.
- [x] **Step 3: Écrire la migration.** `has_role` et `is_member` renvoient faux si l'école n'est pas `active`, y compris pour la lecture de ses propres rattachements. Les deux fonctions publiques vérifient `is_platform_admin()`. `platform_admins` : aucune écriture pour `authenticated`.
- [x] **Step 4: Lancer** `npx supabase db reset && npx vitest run` : succès.
- [x] **Step 5: Commit** `feat: platform admin and school suspension`

### Task 4: Invitations et journal d'audit

**Files:**
- Create: `supabase/migrations/0003_members_audit.sql`, `lib/server/invite.ts`, `tests/invite.test.ts`

**Interfaces:**
- Produces: `inviteMember(callerId: string, schoolId: string, email: string, role: Role): Promise<{ userId: string }>` ; `audit_log(id, school_id, actor_id, action, target_id, created_at)`

- [x] **Step 1: Écrire les tests**

```ts
test('un e-mail existant reçoit un second rattachement', async () => {
  const r = await inviteMember(dirA.id, A, teacherB.email, 'enseignant')
  expect(r.userId).toBe(teacherB.id)
})
test('un enseignant ne peut pas inviter', async () => {
  await expect(inviteMember(teacherA.id, A, 'n@test.ma', 'parent')).rejects.toThrow('forbidden')
})
test('le dernier compte direction ne peut pas être supprimé', async () => {
  const { error } = await dirA.client.from('memberships')
    .delete().eq('school_id', A).eq('user_id', dirA.id)
  expect(error).not.toBeNull()
})
test('le journal est en lecture seule', async () => {
  const { data } = await dirA.client.from('audit_log').delete().eq('school_id', A).select()
  expect(data ?? []).toEqual([])
})
```

`createUser` renvoie aussi `email` à partir de cette tâche.

- [x] **Step 2: Lancer** : échec.
- [x] **Step 3: Implémenter.** `inviteMember` vérifie la direction et l'école active, réutilise le compte existant ou appelle `auth.admin.inviteUserByEmail`. Déclencheurs SQL : protéger le dernier `direction` (mise à jour et suppression) ; journaliser chaque changement de `memberships`. `audit_log` : lecture `direction` uniquement.
- [x] **Step 4: Lancer les tests** : succès.
- [x] **Step 5: Commit** `feat: invitations and audit log`

### Task 5: Connexion web et choix de l'école

**Files:**
- Create: `app/[locale]/login/page.tsx`, `app/[locale]/schools/page.tsx`, `lib/schools.ts`, `messages/fr.json`, `messages/ar.json`, `tests/schools.test.ts`

**Interfaces:**
- Produces: `listMySchools(client: SupabaseClient): Promise<{ id: string; name: string; roles: Role[] }[]>` ; `direction(locale: 'fr'|'ar'): 'ltr'|'rtl'`

- [x] **Step 1: Écrire les tests**

```ts
test('aucune école : liste vide', async () => {
  expect(await listMySchools(orphan.client)).toEqual([])
})
test('deux rôles dans une école : une seule entrée', async () => {
  const s = await listMySchools(teacherParent.client)
  expect(s).toHaveLength(1)
  expect(s[0].roles.sort()).toEqual(['enseignant', 'parent'])
})
test('arabe de droite à gauche', () => expect(direction('ar')).toBe('rtl'))
test('mêmes clés en français et en arabe', () =>
  expect(Object.keys(ar).sort()).toEqual(Object.keys(fr).sort()))
```

- [x] **Step 2: Lancer** : échec.
- [x] **Step 3: Implémenter.** Connexion par e-mail et mot de passe avec `@supabase/ssr`. `listMySchools` ne retient que les rattachements de l'utilisateur connecté. Liste vide : message « Aucune école n'est liée à ce compte ».
- [x] **Step 4: Lancer les tests**, puis `npm run build` : succès.
- [x] **Step 5: Vérifier à l'écran** `/fr/login` et `/ar/login`.
- [x] **Step 6: Commit** `feat: login and school picker`

