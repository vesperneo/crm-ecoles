# Lot 11d — Bulletin maternelle + vue parent compétences

**Goal** (ADR `2026-12-20-competences-maternelle.md`, section « Lot 11d (suite) ») : la maternelle s'évalue par compétences, pas par notes /20. Aujourd'hui le bulletin web d'un élève maternelle affiche des matières vides et l'écran de progression parent mobile affiche « notes » vides. Ce lot livre le **résumé par compétences** côté web (bulletin) et la **vue compétences** côté mobile (parent).

**Périmètre**

- Lib serveur : `getMaternelleBulletinSummary` (direction/secrétariat/enseignant ; refuse un élève non-maternelle via `not_maternelle`).
- Web : page `bulletins` — détail d'un bulletin maternelle = tableau par domaine (compétence + niveau NA/ECA/A + non évalué) au lieu des moyennes ; absences conservées ; pas de moyenne générale.
- Mobile : `StudentProgressScreen` — enfant cycle `maternelle` : onglet « Notes » remplacé par « Compétences » (catalogue actif × niveau évalué du semestre, groupé par domaine) ; onglet « Bulletin » = résumé par compétences + absences.
- RLS déjà en place (lot 11a) : parent lit `maternelle_assessments` via `is_parent_of`, `maternelle_competencies` via `is_member` (un parent est membre). **Aucune migration SQL.**

**Hypothèses explicites**

- Saisie web direction non incluse (option « éventuellement » de l'ADR) : la saisie reste mobile enseignant (décision 11c). Lot ultérieur si besoin.
- Un élève maternelle peut quand même avoir un `bulletin` (table générique) ; seul l'affichage du résumé change.
- `ChildSummary` gagne `cycle` (colonne déjà existante sur `students`) ; les comptes élève (collège) ne sont jamais maternelle.
- Compétences sans évaluation affichées « Non évalué » (le catalogue actif complet est montré, pas seulement les évaluées).

## Tâches

### Tâche 1 — Lib serveur
- [x] `lib/server/bulletins.ts` : types `MaternelleCompetencyRow` / `MaternelleBulletinSummary` + `getMaternelleBulletinSummary(callerId, schoolId, studentId, yearId, term)` — staff uniquement, `not_maternelle` si cycle ≠ maternelle, catalogue actif (domain/label/position) fusionné avec les évaluations du semestre, absences via `bulletin_absences`.

### Tâche 2 — Web bulletin
- [x] `app/[locale]/schools/[schoolId]/bulletins/page.tsx` : select `students(..., cycle)` ; détail = discriminate `grades` | `maternelle` ; rendu maternelle par domaine avec badges de niveau (`LevelBadge` : acquis vert / en cours ambre / non acquis + non évalué gris).
- [x] `messages/fr.json` + `ar.json` : `admin.bulletins.detail.maternelle.*`.

### Tâche 3 — Mobile vue parent
- [x] `student_progress_repository.dart` : `AcquisitionLevel` + helpers déplacés depuis `teacher_repository` (re-export pour compat) ; `ChildSummary.cycle` (+ `isMaternelle`) ; `MaternelleProgressRow` + `listMaternelleProgress(schoolId, studentId, yearId, term)`.
- [x] `teacher_repository.dart` : ré-export des symboles déplacés (imports enseignants inchangés).
- [x] `student_progress_screen.dart` : onglet « Compétences » + bulletin maternelle (`_maternelleBulletinContent`, `_LevelPill`) pour `cycle == 'maternelle'` ; rechargement au changement de semestre ; absences chargées pour le bulletin maternelle.
- [x] `strings.dart` : `competenciesTitle`, `levelNotAssessed`, `bulletinCompetencies` (FR/AR).

### Tâche 4 — Tests & vérification
- [x] `tests/maternelle.test.ts` (+5, **12/12**) : résumé (niveaux par compétence, non évalué → null, compteur, domaine renseigné) ; `not_maternelle` sur primaire ; `student_not_found` cross-école ; secrétariat autorisé ; `forbidden` parent.
- [x] Mobile : `fakes.dart` (buildChild cycle + fake progress) ; `student_progress_screen_test.dart` (+2 : onglet compétences avec badges, bulletin maternelle sans moyenne) — **70/70 tests**, `flutter analyze` 0.
- [x] `npx tsc --noEmit` ✓ · `npm run lint` ✓ · `npm run build` ✓ (route `/bulletins` ✓) · `flutter test` 70/70 ✓.
- [x] Commit `1ebf5d9 feat: maternelle bulletin + parent competency view (lot 11d)`.

## Limites connues

- Pas de vérification live navigateur (page bulletins maternelle non rendue manuellement — la chaîne est couverte par tests d'intégration + build).
- Le formulaire « Générer le bulletin » liste toujours tous les élèves sans distinction de cycle (volontaire : un bulletin maternelle existe, seul le résumé change).
- `docs/` reste non suivi par git (pattern constant depuis le lot 1).

## Débloque

Les parents d'élèves maternelles voient enfin les compétences de leur enfant (fin du « notes vides ») ; le bulletin web maternelle est distinct du notaif (point 5 de l'ADR). Chaîne maternelle bout-en-bout : catalogue (11b) → saisie mobile (11c) → lecture parent/bulletin (11d).