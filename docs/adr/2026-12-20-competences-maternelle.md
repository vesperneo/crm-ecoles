# ADR — Évaluation par compétences (maternelle)

**Statut : ACCEPTÉ** (2026-12-20) — arbitrage utilisateur : **D1** = 3 niveaux `na/eca/a` · **D2** = catalogue par école · **D3** = domaines standards (Langage oral / Écriture / Découverte du monde / Motricité / Nombre) · **D4** = écriture enseignant+direction · **D5** = lot 11a d'abord.
**Date : 2026-12-20** — Lot : 11 (phasé 11a / 11b / 11c)

**Lot 11a — FAIT** (commit `27a6abf`) : migration `0021_maternelle_competences.sql` (enum `acquisition_level('na','eca','a')` + `maternelle_competencies` + `maternelle_assessments` + RLS + trigger `not_maternelle`) + `lib/maternelle.ts` (`AcquisitionLevel`, `DEFAULT_MATERNELLE_COMPETENCIES`) + `tests/maternelle.test.ts` (7/7). Tables créées **vides**.

**Lot 11b — FAIT** (commit `50344d6`) — **redéfini en « catalogue de compétences »** (prérequis sans ambiguïté) au lieu de la saisie : la saisie a un **fork d'architecture** (enseignants = mobile via 8b/3b ; direction = web ; D4 veut les deux → à arbitrer). Livré : page `/maternelle` (direction+secrétariat) — initialiser depuis `DEFAULT_MATERNELLE_COMPETENCIES`, liste **par domaine**, ajouter/activer-désactiver/supprimer ; 4 actions ; nav ; messages FR/AR. `tsc`/`eslint`/`build` ✓ ; **live** (état non initialisé : aperçu défaut + bouton) ✓.

**Lot 11c — FAIT** (commit `3281e8f`) — arbitrage retenu : **mobile enseignants, élèves par classe** (réutilise le cloisonnement 8b). `MaternelleAssessmentScreen` (classe maternelle → élève × semestre → niveau NA/ECA/A par compétence, groupées par domaine) ; repository `listMaternelleCompetencies` / `listMaternelleAssessments` / `setMaternelleAssessments` (upsert) ; navigation : une classe `maternelle` ouvre l'écran d'évaluation ; modèles `AcquisitionLevel` / `MaternelleCompetency` ; fake + 2 tests widget. `flutter analyze` 0 · **68/68 tests** · `flutter build web` ✓. **Prérequis démo** : catalogue initialisé (11b) + classes maternelle + inscriptions + affectations enseignant (8a/8b).

**Lot 11d (suite)** : bulletin maternelle (résumé par compétences) + **vue parent/élève** — la maternelle n'a pas de compte élève, et l'écran de progression parent affiche encore « notes » vides ; le parent doit voir les **compétences**. Éventuellement saisie web direction (en complément du mobile enseignant).

## Contexte

Le modèle actuel d'évaluation est **notaif** : `grades(value 0–20, coefficient, subject, term)` + `bulletins` (élève/année/semestre, draft/validated) agrégés par `bulletin_subjects` (moyenne par matière) + `bulletin_absences`. Adapté au **primaire/collège**.

La **maternelle** (cycle ajouté au lot 10) s'évalue autrement : pas de notes /20, mais des **compétences** avec des **niveaux d'acquisition**. AGENTS.md cite « compétences maternelle ». C'est un **modèle pédagogique distinct** → nouvelle modélisation, à ne pas confondre avec `grades`.

> ⚠️ Le **curriculum** (quelles compétences, quels domaines, quelle échelle) est un choix pédagogique/réglementaire. Je ne l'invente pas : je propose un **mécanisme générique** + un jeu par défaut **à valider** par l'utilisateur/les écoles.

## Proposition de modèle (mécanisme générique)

1. **Catalogue de compétences par école** (miroir de `school_levels`) :
   `maternelle_competencies(id, school_id, domain, label, position, is_active)`
   - `domain` = regroupement (ex. « Langage oral », « Écriture », « Découverte du monde », « Motricité », « Nombre ») — **défaut à valider**.
   - `label` = compétence précise. Seed d'un défaut par école (comme les niveaux), personnalisable.
2. **Échelle d'acquisition** (défaut **3 niveaux**, à valider) : `na` (non acquis), `eca` (en cours d'acquisition), `a` (acquis). Échelle fixé par défaut ; possible 4 niveaux plus tard.
3. **Évaluations** : `maternelle_assessments(id, school_id, student_id, academic_year_id, term, competency_id, level, noted_by, noted_at)` ; `unique(student_id, year, term, competency_id)` ; `level` ∈ échelle ; FK compète → `maternelle_competencies`. RLS : lecture membre/famille, écriture direction/enseignant (pas secrétariat ? — à trancher).
4. **Bulletin maternelle** : réutilise `bulletins` (élève/année/semestre/statut) mais le **résumé** est par compétences (regroupées par domaine, avec niveaux) au lieu de moyennes par matière. Lib `getMaternelleBulletinSummary` + vue web/mobile adaptée (les parents d'élève maternelle voient les compétences).
5. **Coexistence** : un élève **maternelle** est évalué par compétences (pas de `grades`) ; primaire/collège gardent les notes. Pas de mélange dans un même bulletin.

## Phasage proposé

- **Lot 11a** — Schéma : `maternelle_competencies` (+ seed défaut) + `maternelle_assessments` + RLS + échelle (enum ou CHECK) + tests.
- **Lot 11b** — Saisie : UI enseignant (sélection élève maternelle → cocher les niveaux par compétence/semestre) + actions + restrictions (enseignant limité à ses classes — réutilise le cloisonnement 8b).
- **Lot 11c** — Bulletin maternelle : résumé par compétences + vue web/mobile (parent/élève) + distinction bulletin maternelle vs notaif.

## Décisions à arbitrer

- **D1 — Échelle** : 3 niveaux (NA/ECA/A) ? 4 niveaux ? ou numérique (1–4) ? *(Recommandé : 3 niveaux NA/ECA/A.)*
- **D2 — Catalogue compétences** : par école (personnalisable, seed défaut) comme `school_levels` ? *(Recommandé : oui.)*
- **D3 — Domaines par défaut** : lesquels semer (Langage oral / Écriture / Découverte du monde / Motricité / Nombre) ? ou liste fournie par l'utilisateur ? *(À valider — je ne invente pas le curriculum sans accord.)*
- **D4 — Écriture des évaluations** : direction+**enseignant** seulement (pas secrétariat) ? *(Recommandé : enseignant (+direction), cohérent avec la saisie de notes.)*
- **D5 — Périmètre de cette session** : lot complet 11a+b+c, ou seulement 11a (socle schéma) d'abord ?

## Recommandation

Option **D1=3 niveaux**, **D2=par école**, **D3=domaines standards français maternelle** (à confirmer/corriger par l'utilisateur), **D4=enseignant+direction**, **D5=11a d'abord** (socle schéma+RLS+seed+tests), puis 11b/11c.