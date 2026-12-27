# Lot 3a — Absences, notes, devoirs et bulletins (web/backend)

**Goal:** Permettre au corps enseignant et à la direction de saisir les absences, les notes et les devoirs, et à la direction de générer et valider des bulletins, avec isolation RLS et lecture parent/élève préparée pour l'application mobile future (lot 3b).

**Architecture:** Nouvelles tables dans `public` avec `school_id` et RLS ; fonctions serveur réservées à la direction/aux enseignants pour les saisies ; helpers SQL de visibilité parent/élève sur les classes ; RPC SQL pour le résumé des bulletins. Interface Next.js localisée FR/AR sous `/[locale]/schools/[schoolId]`.

**Tech Stack:** PostgreSQL/Supabase (RLS, triggers, RPC), Next.js 16, TypeScript, Vitest.

**Spec:** `docs/superpowers/specs/CRM multi-écoles document de conception.md` (phase 5 : « Absences, notes, devoirs, application mobile »).

## Hors périmètre de ce lot

- Application Flutter + Firebase Cloud Messaging (lot 3b — SDK non disponible localement). Le RLS est dès à conçu pour que le mobile ne fasse que lire.
- Emploi du temps (aucune table prévue par la spec pour ce lot).
- Restreindre les saisies aux « classes de l'enseignant » : en v1, toute l'équipe scolaire de l'école (direction + enseignants) saisit ; l'affectation enseignant-classe viendra en amélioration.

## Contraintes globales

- RLS activée partout, refus par défaut ; toute table porte `school_id uuid not null`.
- Un parent ne voit que les données de ses propres enfants ; un élève (collège) que les siennes ; une école ne voit jamais les données d'une autre.
- Matrice d'accès : écriture absences/notes/devoirs = `direction` + `enseignant` ; lecture = `direction`, `secretariat`, `enseignant` + parent/élève concernés ; `comptable` n'a pas accès au suivi scolaire. Bulletins : génération = `direction` + `secretariat`, validation = `direction` uniquement.
- `service_role` reste côté serveur ; aucun texte d'interface en dur (FR/AR dans `messages/`).
- Leçons du lot 2 : les pages serveur vérifient l'authentification AVANT toute requête table (le rôle `anon` n'a aucun privilège) ; chaque page exporte `instant = false` (Cache Components) ; pas d'embed PostgREST entre tables sans clé étrangère directe.
- Cohérence élève/classe/année vérifiée par trigger (comme `validate_enrollment_level`) : erreur `not_enrolled`.

## Tâches

### Tâche 1 — Absences
- [x] Créer `tests/attendance.test.ts` (rouge) : saisie par un enseignant pour un élève inscrit ; refus `not_enrolled` si non inscrit ; secrétariat en lecture seule ; parent ne voit que son enfant ; école B invisible.
- [x] Migration `supabase/migrations/0007_attendance.sql` : table `attendance` (`student_id`, `class_id`, `academic_year_id`, `academic_date`, `status 'absent'|'justified'`, `notes`, `recorded_by`), unique `(student_id, academic_date)`, FK composées vers `students` et `classes`, trigger `validate_attendance_context` (inscription cohérente → `not_enrolled`), RLS selon la matrice.
- [x] `lib/server/attendance.ts` : `recordAttendance(callerId, schoolId, input)` — remplace les lignes de la classe/année/date (sémantique « remplacer »), validations et erreurs mappées (`invalid`, `forbidden`, `not_enrolled`, `duplicate`).
- [x] Appliquer la migration (`node scripts/apply-migration.mjs supabase/migrations/0007_attendance.sql` — `db push` indisponible ici) et lancer les tests (vert).
- [x] Commit `feat: attendance recording and RLS`.

### Tâche 2 — Notes
- [x] Créer `tests/grades.test.ts` (rouge) : saisie par enseignant ; note hors 0–20 refusée ; `not_enrolled` ; coefficient et semestre ; parent/élève en lecture seule sur leur périmètre ; comptable sans accès.
- [x] Migration `supabase/migrations/0008_grades.sql` : table `grades` (`student_id`, `class_id`, `academic_year_id`, `subject`, `value numeric(4,2)` 0–20, `coefficient` > 0 défaut 1, `term` 1–2, `recorded_by`), trigger `validate_grade_context`, RLS selon la matrice.
- [x] `lib/server/grades.ts` : `recordGrade(callerId, schoolId, input)`.
- [x] Appliquer et lancer les tests (vert).
- [x] Commit `feat: grades recording and RLS`.

### Tâche 3 — Devoirs
- [x] Créer `tests/homework.test.ts` (rouge) : création par enseignant ; lecture par le parent d'un élève inscrit à la classe ; refus pour un parent d'un élève non inscrit ; lecture par l'élève concerné.
- [x] Migration `supabase/migrations/0009_homework.sql` : table `homework` (`class_id`, `academic_year_id`, `title`, `description`, `due_date`, `created_by`), helpers `is_parent_of_class(p_class uuid)` et `is_student_in_class(p_class uuid)` (security definer, miroir de `is_parent_of`/`is_student_self` via `enrollments`), RLS selon la matrice.
- [x] `lib/server/homework.ts` : `createHomework(callerId, schoolId, input)`.
- [x] Appliquer et lancer les tests (vert).
- [x] Commit `feat: homework and class visibility helpers`.

### Tâche 4 — Bulletins
- [x] Créer `tests/bulletins.test.ts` (rouge) : génération (brouillon) par secrétariat/direction ; résumé chiffré exact (moyennes pondérées par matière, absences total/justifiées) ; validation par la direction ; refus de validation par un enseignant ; lecture parent/élève.
- [x] Migration `supabase/migrations/0010_bulletins.sql` : table `bulletins` (`student_id`, `academic_year_id`, `term`, `status 'draft'|'validated'`, `validated_by`, `validated_at`), unique `(student_id, academic_year_id, term)`, RPC `bulletin_subjects(p_student uuid, p_year uuid, p_term int)` (moyenne pondérée par matière) et `bulletin_absences(p_student uuid, p_year uuid)` (total/justifiées pour l'année), RLS selon la matrice. Les RPC autorisent aussi `service_role` (appels serveur de la lib — `auth.uid()` y est nul).
- [x] `lib/server/bulletins.ts` : `generateBulletin` (upsert → brouillon), `validateBulletin` (direction uniquement), `getBulletinSummary` (RPC + moyenne générale pondérée).
- [x] Appliquer et lancer les tests (vert).
- [x] Commit `feat: bulletins with direction validation`.

### Tâche 5 — Interface web scolarité
- [x] `app/[locale]/schools/[schoolId]/` : étendre la coque (nav : absences, notes, devoirs, bulletins) et créer les pages `attendance/`, `grades/`, `homework/`, `bulletins/` avec formulaires via Server Actions (`ActionForm` client) et messages FR/AR complétés. Saisie des absences : composant client filtrant les élèves de la classe choisie ; détail d'un bulletin via `?view=<id>`.
- [x] Étendre `actions.ts` (`recordAttendanceAction`, `recordGradeAction`, `createHomeworkAction`, `generateBulletinAction`, `validateBulletinAction`) et `KNOWN_ERRORS` (`not_enrolled`, `bulletin_not_found`, `no_entries`). Validation de l'année scolaire dans `generateBulletin`.
- [x] Vérifier `vitest` (85), `eslint`, `tsc --noEmit`, `npm run build`.
- [x] Commit `feat: web admin for attendance, grades, homework and bulletins`.

### Tâche 6 — Vérification finale
- [x] Vérifier à l'écran `/fr/schools` et `/ar/schools` et les pages école (LTR/RTL), puis résumé. (13/13 vérifications HTTP sur le build de production : pages Lot 2 sans régression + 4 nouvelles pages FR/AR, redirections anonymes, détail de bulletin.)