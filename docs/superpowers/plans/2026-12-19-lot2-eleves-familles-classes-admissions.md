# Lot 2 — Élèves, familles, classes et admissions

**Goal:** Permettre au secrétariat et à la direction de gérer les élèves, leurs responsables, les années/classes/inscriptions et les demandes d'admission, avec isolation RLS et comptes élèves réservés au collège.

**Architecture:** Nouvelles tables dans `public` avec `school_id` et RLS ; fonctions serveur réservées à la direction/secrétariat pour les opérations nécessitant `service_role` (création de comptes). Interface Next.js localisée FR/AR sous `/[locale]/schools/[schoolId]`.

**Tech Stack:** PostgreSQL/Supabase (RLS, triggers), Next.js 16, TypeScript, Vitest.

## Contraintes globales

- RLS activée partout, refus par défaut ; toute table liée à une école porte `school_id uuid not null`.
- Comptes élèves : collège uniquement (jamais de compte pour un élève du primaire).
- Un parent ne voit que ses propres enfants ; une école ne voit jamais les données d'une autre.
- `service_role` reste côté serveur ; aucun texte d'interface en dur (FR/AR).

## Tâches

### Tâche 1 — Élèves, familles et comptes élèves
- [x] Créer `tests/students.test.ts` (rouge).
- [x] Migration `supabase/migrations/0004_students.sql` : `education_cycle`, `students`, `guardians`, `student_guardians`, helpers `is_parent_of` / `is_student_self`, trigger de validation des comptes, RLS.
- [x] `lib/server/admin.ts` (client admin partagé, recherche/invitation utilisateur, contrôle rôle école active) et `lib/server/students.ts` (`createStudent`, `addGuardian`) ; refactor `lib/server/invite.ts`.
- [x] Appliquer la migration et lancer les tests (vert).
- [x] Commit `feat: students, guardians and student accounts`.

### Tâche 2 — Années scolaires, classes et inscriptions
- [x] Créer `tests/academics.test.ts` (rouge).
- [x] Migration `supabase/migrations/0005_academics.sql` : `academic_years`, `classes`, `enrollments`, trigger de cohérence cycle élève/classe, RLS.
- [x] Appliquer et lancer les tests (vert).
- [x] Commit `feat: academic years, classes and enrollments`.

### Tâche 3 — Admissions
- [x] Créer `tests/admissions.test.ts` (rouge).
- [x] Migration `supabase/migrations/0006_admissions.sql` : `leads`, RLS direction/secrétariat, trigger `updated_at`.
- [x] `lib/server/leads.ts` : `convertLead` (crée l'élève via `createStudent`, marque la demande `enrolled`).
- [x] Appliquer et lancer les tests (vert).
- [x] Commit `feat: admissions leads and conversion`.

### Tâche 4 — Interface web secrétariat
- [x] `app/[locale]/schools/[schoolId]/` : coque école + pages élèves, classes, admissions, formulaires via Server Actions (`ActionForm` client) et messages FR/AR complétés.
- [x] Lien « Gérer l'école » depuis `/schools` pour direction/secrétariat.
- [x] Vérifier `vitest`, `eslint`, `tsc --noEmit`, `npm run build`.
- [x] Commit `feat: web admin for students, classes and admissions`.

### Tâche 5 — Vérification finale
- [x] Vérifier à l'écran `/fr/schools` et `/ar/schools` et les pages école (LTR/RTL), puis résumé.

