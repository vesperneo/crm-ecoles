# Lot 8 — Affectation enseignant ↔ classe

**Goal:** relier explicitement les enseignants aux classes (et, ensuite, cloisonner « de ses classes » absences/notes/devoirs/emploi du temps). Aucun lien n'existe aujourd'hui : la RLS par rôle laisse un `enseignant` voir et écrire **toute** l'école.

**ADR — modélisation de l'affectation**

- **Option A (retenue)** — table `class_teachers` (school_id, class_id, academic_year_id, teacher_user_id, subject nullable). Many-to-many, par année scolaire, matière optionnelle. Correspond aux écoles marocaines : une classe a plusieurs professeurs (par matière), un professeur enseigne plusieurs classes. Explicite, auditable, n'alourdit aucune table existante, réutilise le motif FK composite `(class_id, academic_year_id, school_id)` déjà employé par `timetable_entries`.
- **Option B (refusée)** — colonne `classes.teacher_id`. Un seul professeur par classe : ne représente pas les professeurs par matière ; confond « titulaire » et « professeur ». Insuffisant pour le domaine.
- **Option C (refusée)** — `timetable_entries.teacher_id` (déduction). Confond planification et responsabilité ; « mes classes » dépendrait de l'exhaustivité de l'emploi du temps ; il faudrait malgré tout une table explicite pour les permissions.

**Découpage en tranches verticales**

- **Lot 8a (cette itération)** — migration 0018 : table `class_teachers` + RLS + trigger de validation (additif, sans verrouillage) ; UI web d'affectation sur la page classes (direction/secretariat) ; tests d'isolation/CRUD. **Aucun verrouillage RLS encore** → aucun enseignant n'est bloqué.
- **Lot 8b** — cloisonnement RLS : helper `is_teacher_of_class` ; un `enseignant` limité à ses classes affectées sur `classes`/`attendance`/`grades`/`homework`/`timetable_entries` (direction/secretariat conservent l'accès complet) ; tests de non-régression cross-classe.
- **Lot 8c** — mobile : emploi du temps enseignant + vérification du cloisonnement automatique de « Mes classes ».

## Hypothèses explicites

- L'affectation est gérée par **direction + secretariat** (cohérent avec la gestion des classes) ; un enseignant **lit** ses propres affectations (prépare le 8b/8c) mais n'écrite pas.
- Le trigger exige que l'utilisateur ait une membership `enseignant` **ou** `direction` dans l'école (backstop DB ; le formulaire ne liste que `enseignant`).
- L'affichage des noms passe par la résolution **email** des `user_id` via le client service-role (`getAdmin().auth.admin.listUsers`), côté serveur uniquement, pour direction/secretariat.
- `subject` est optionnel (un professeur peut être affecté à une classe sans matière precise pour l'instant).

## Tâches (Lot 8a)

### Tâche 1 — Migration 0018
- [x] Table `class_teachers` (+ index, FK composite, unicité `(class_id, academic_year_id, teacher_user_id)`).
- [x] RLS select (direction/secretariat + soi-même), insert/update/delete (direction/secretariat), grants.
- [x] Trigger `validate_class_teacher` (membership enseignant/direction requise).
- [x] Appliquer via `node scripts/apply-migration.mjs`.

### Tâche 2 — Web (affectation)
- [x] `lib/server/admin.ts` : helper `getUserEmails(ids)` (map id→email via listUsers paginé).
- [x] `actions.ts` : `assignTeacherAction` + `removeTeacherAction` (+ KNOWN_ERRORS `invalid_teacher`, `assignment_not_found`).
- [x] `classes/page.tsx` : section « Enseignants des classes » (liste) + formulaire d'affectation (classe, enseignant, matière) et retrait.
- [x] `messages/fr.json` + `messages/ar.json` : clés `admin.classes.assignments` (+ success/error).

### Tâche 3 — Tests & vérification
- [x] `tests/class_teachers.test.ts` : direction/secretariat CRUD ; enseignant lit ses affectations, n'écrit pas ; isolement cross-école ; doublon refusé ; enseignant invalide refusé.
- [x] `npx.cmd eslint`, `npx.cmd tsc --noEmit`, `npx.cmd vitest run` (fichier + non-régression), `npm.cmd run build`.
- [x] Commit `feat: teacher-class assignments (lot 8a)`.

## Tâches (Lot 8b) — cloisonnement RLS « de ses classes »

**Décision d'implémentation** : policies **RESTRICTIVE** (additives) plutôt que drop/recréer des policies permissives. Les policies existantes (direction/sekritariat accès complet, parent/élève famille) restent intactes → risque de régression minimal pour les non-enseignants. Une policy restrictive ne contraint que ce qu'elles accordent déjà.

**Constat architectural** : `SchoolShell` gate les pages académiques web sur `direction || secretariat` (un enseignant pur reçoit `notFound`). Les enseignants travaillent **uniquement via mobile** (client Supabase utilisateur → RLS s'applique). Les écritures web passent par les libs serveur qui utilisent le client **admin** (contourne RLS) + contrôle de rôle applicatif — réservées direction/sekritariat. Donc **aucun changement de lib nécessaire** : le RLS couvre exactement le flux enseignant réel (mobile).

### Tâche 1 — Migration 0019
- [x] Fonction `is_teacher_of_class(p_class uuid)` (security definer, miroir de `is_parent_of_class`).
- [x] Policies restrictives : select/insert/update/delete sur `attendance`/`grades`/`homework` ; select sur `timetable_entries` et `classes`. Condition : `direction/secretariat OU non-enseignant OU is_teacher_of_class`.

### Tâche 2 — Tests
- [x] `tests/teacher_scoping.test.ts` (8 tests) : enseignant affecté ne voit/écrit que sa classe ; non affecté ne voit rien ; direction tout voit ; parent seulement son enfant.
- [x] `tests/timetable.test.ts` : test enseignant mis à jour (non affecté → voit plus rien).
- [x] Non-régression : `grades` + `attendance` (18/18), `timetable` (13/13), `class_teachers` (8/8).

### Tâche 3 — Vérification
- [x] Migration 0019 appliquée. `tsc` + `eslint` OK. (Build inchangé — aucun code app modifié.)
- [x] Commit `feat: teacher class scoping RLS (lot 8b)`.

### Conséquence mobile (à traiter au lot 8c)
Après 8b, un enseignant **sans affectation** ne voit plus aucune classe ni donnée académique sur mobile (comportement sécurisé attendu). Le lot 8c doit : vérif/polish du flux enseignant mobile avec affectations, emploi du temps enseignant (reporté du lot 7), et éventuellement semer des affectations dans l'école synthétique pour la démo.