# Lot 6 — Emploi du temps

**Goal:** couvrir le dernier module v1 de la spec (« classes et emploi du temps ») : un emploi du temps hebdomadaire par classe/année scolaire, géré par la direction et le secrétariat, consultable par les enseignants, parents et élèves (lecture — la vue mobile arrive dans un lot ultérieur).

**Architecture:** table `timetable_entries` (une matière par classe/année/jour/période) avec RLS sur le motif de homework (lecture : staff + parent via `is_parent_of_class` + élève via `is_student_in_class` ; écriture : direction+secrétariat) ; lib serveur d'ajout/suppression ; page web avec grille hebdomadaire + formulaire d'ajout + liste des créneaux avec suppression.

**Tech Stack:** PostgreSQL/Supabase (RLS), Next.js 16, TypeScript, Vitest.

**Spec:** v1 « classes et emploi du temps » ; rôle enseignant « de ses classes » (consultation) ; secrétariat/direction (gestion).

## Hypothèses explicites

- Semaine : `day_of_week` 1=lundi … 6=samedi (dimanche hors emploi du temps) ; `period` 1–12 (créneaux numérotés, pas d'heures absolues en v1).
- Une seule matière par (classe, année, jour, période) — contrainte unique ; conflit à la saisie → `duplicate`.
- Écriture : **direction + secrétariat** (la gestion de l'emploi du temps est administrative) ; enseignants/parents/élèves en **lecture seule** (RLS).
- Grille : lignes = périodes 1..max utilisée, colonnes = lundi..samedi ; cellule = matière (+ salle) ; pas d'édition inline en v1 (corriger = supprimer + recréer) — amélioration ultérieure.
- **Salle** (`room`) optionnelle, texte libre.
- L'année scolaire est portée par la classe (FK composite `class_id, academic_year_id, school_id` → `classes`) — pas de sélecteur d'année séparé.
- La vue mobile de l'emploi du temps (app Flutter) est un lot ultérieur — la RLS est dès à conçue pour.
- Notifications (FCM) : toujours hors périmètre (projet Firebase requis).

## Contraintes globales

- RLS activée partout, refus par défaut ; toute table porte `school_id uuid not null`.
- Un parent ne voit que les emplois du temps des classes de ses enfants ; un élève que celui de sa classe ; une école ne voit jamais les données d'une autre.
- `service_role` strictement côté serveur ; aucun texte en dur (FR/AR dans `messages/`).
- Leçons des lots précédents : auth avant requête ; `instant = false` ; pas d'embed sans FK directe ; rate limit d'auth → runs espacés.

## Tâches

### Tâche 1 — Backend emploi du temps
- [ ] Créer `tests/timetable.test.ts` (rouge) : direction et secrétariat ajoutent ; enseignant/parent/élève refusés (`forbidden`) ; créneau déjà occupé → `duplicate` ; jour/période hors bornes ou matière vide → `invalid` ; classe d'une autre école → `invalid` ; suppression par direction/secrétariat, suppression en double → `entry_not_found`, suppression hors école → `entry_not_found` ; lecture RLS : parent d'un élève de la classe OK, parent d'un élève hors classe vide, élève de la classe OK, élève hors classe vide, enseignant de l'école OK, autre école vide.
- [ ] Migration `supabase/migrations/0017_timetable.sql` : table `timetable_entries` (`class_id`, `academic_year_id`, `day_of_week` 1–6, `period` 1–12, `subject`, `room`, FK composite vers `classes`, unique `(class_id, academic_year_id, day_of_week, period)`), RLS selon la matrice.
- [ ] `lib/server/timetable.ts` : `addTimetableEntry` et `removeTimetableEntry` (contrôles direction+secrétariat, validations, erreurs mappées).
- [ ] Appliquer la migration (`node scripts/apply-migration.mjs`) et lancer les tests (vert).
- [ ] Commit `feat: timetable entries and RLS`.

### Tâche 2 — Interface web emploi du temps
- [x] Page `/[locale]/schools/[schoolId]/timetable/` : sélecteur de classe (formulaire GET `?class=`), grille hebdomadaire (lundi..samedi × périodes 1..max, cellules matière + salle), formulaire d'ajout (jour, période, matière, salle), liste des créneaux avec suppression ; onglet « Emploi du temps » dans la coque (direction+secrétariat).
- [x] Actions : `addTimetableEntryAction`, `removeTimetableEntryAction` ; `KNOWN_ERRORS` += `entry_not_found` (`duplicate` existe déjà).
- [x] Messages FR/AR : nav + section `timetable` (titre, sous-titre, jours, période, matière, salle, ajouter, supprimer, vides, erreurs `duplicate`/`entry_not_found`).
- [x] Vérifier `vitest` (169/169), `eslint`, `tsc --noEmit`, `npm run build`.
- [x] Commit `feat: timetable web UI`.

### Tâche 3 — Vérification finale
- [x] Vérifier à l'écran (5/5 live : redirection anonyme, sélecteur FR, grille FR avec cellules/salle/liste, grille AR/RTL, accès secrétariat), RLS parent/élève couverte par les tests ; puis résumé.