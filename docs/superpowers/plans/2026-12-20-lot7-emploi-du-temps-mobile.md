# Lot 7 — Emploi du temps mobile

**Goal:** compléter l'app Flutter (lot 3b) : les parents consultent l'emploi du temps de leurs enfants et les élèves le leur, dans l'écran de suivi existant.

**Architecture:** aucune migration — le backend (lot 6) expose déjà `timetable_entries` avec la RLS `is_parent_of_class` / `is_student_in_class`. Côté mobile : une méthode de repository + un onglet « Emploi du temps » dans `StudentProgressScreen`.

**Tech Stack:** Flutter (supabase_flutter), Dart, `flutter test`.

## Périmètre

- **Parents** : onglet emploi du temps dans le suivi de chaque enfant.
- **Élèves (collège)** : onglet emploi du temps dans « Ma scolarité ».
- **Enseignants** : hors périmètre ici (espace de saisie déjà livré ; la vue grille mobile arrivera avec l'affectation enseignant-classe).
- Backend déjà testé (lot 6, suite web 169/169) — aucune nouvelle règle d'accès.

## Hypothèses explicites

- Rattachement à la classe via `enrollments` (année en cours de l'école) puis `timetable_entries` filtré par classe — la RLS limite déjà chaque requête au périmètre parent/élève.
- Affichage mobile : liste **groupée par jour** (lundi→samedi), chaque créneau « Période N — Matière (+ salle) » — plus lisible sur téléphone qu'une grille 6 colonnes.
- Chaînes FR/AR ajoutées (titre, jours, période, vide) dans `lib/l10n/strings.dart` (parité de clés testée).
- Les repositories Supabase mobiles ne sont pas testés contre une vraie base (pattern existant : les écrans sont testés avec des repositories fictifs ; la logique d'accès est couverte par la suite web).

## Tâches

### Tâche 1 — Repository + modèle mobile
- [x] `TimetableSlot` (jour, période, matière, salle) + `listStudentTimetable(studentId, schoolId)` dans `StudentProgressRepository` (implémentation Supabase : année en cours → inscriptions → classes → créneaux).
- [x] Chaînes FR/AR + `Strings.dayLabel`.

### Tâche 2 — Onglet emploi du temps
- [x] `StudentProgressScreen` : 5e onglet « Emploi du temps » (liste groupée par jour), chargement parallèle existant étendu ; message vide.
- [x] Repository fictif + 2 tests widgets (regroupement par jour, état vide).

### Tâche 3 — Vérification
- [x] `flutter analyze` (0), `flutter test` (64/64), `flutter build web` ✓.
- [x] Commit `feat: mobile timetable view`.