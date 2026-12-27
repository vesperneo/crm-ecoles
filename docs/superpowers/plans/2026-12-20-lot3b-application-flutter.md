# Lot 3b — Application Flutter (Parents, Élèves, Enseignants)

**Goal:** livrer l'application mobile white label FR/AR (RTL) branchée sur le même backend Supabase (RLS existante des lots 1–4b) : les parents suivent leurs enfants, les élèves du collège suivent leur scolarité, les enseignants saisissent absences/notes/devoirs.

**Architecture:** projet Flutter dans `mobile/` (même dépôt, versionné avec le web) ; `supabase_flutter` (auth + Postgres + RLS) ; dépôt de dépendances minimal (`provider`) ; couches injectables : `SupabaseClient` → repositories → view models (`ChangeNotifier`) → écrans — testable sans Supabase réel (repositories fictifs dans les tests).

**Tech Stack:** Flutter 3.50.3 stable (Dart 3.14.3), supabase_flutter, provider, `flutter test`, `flutter build web`.

**Spec:** rôle enseignant « Absences, notes, devoirs de ses classes — Mobile et web » ; parent « Suivre ses enfants — Mobile » ; élève collège « Notes, devoirs — Mobile » ; « une seule application mobile sert toutes les écoles » (white label : `primary_color` + `logo_url` de `schools`).

## Hypothèses explicites

- **Vérification de cette tranche** : `flutter analyze`, `flutter test` (unitaires + widgets), `flutter build web` (compilation complète). Le SDK Android n'est pas installé sur cette machine et iOS exige macOS : les builds appareil (`flutter build apk`/`ipa`) seront faits plus tard (Android Studio à installer — décision utilisateur).
- **Notifications (FCM) reportées** : nécessitent un projet Firebase externe (fichiers de configuration) — lot 3c.
- **Emploi du temps reporté** : aucune table prévue par la spec pour ce lot.
- **Écritures mobiles directes** : l'app écrit dans les tables via PostgREST ; ce sont la RLS, les triggers et le journal d'audit (lot 5a) qui appliquent les règles (pas de libs serveur Next.js côté mobile). La saisie d'absences = suppression des lignes du jour pour la classe puis insertion (non transactionnel en v1).
- **Périmètre enseignant** = niveau école (comme le web v1) ; la restriction « classes de l'enseignant » (table d'affectation) est une amélioration ultérieure.
- **Config Supabase embarquée** : URL + clé *publishable* (valeurs publiques, comme le web ; la RLS protège tout).
- Rôles web-only (direction, secrétariat, comptable) : pas d'espace de travail mobile dédié ; message explicite si l'utilisateur n'a aucun rôle mobile.
- FR/AR : tables de chaînes Dart (`lib/l10n/`), RTL via `Directionality` selon la locale — même vocabulaire que `messages/fr.json`/`ar.json` du web.

## Contraintes globales

- RLS appliquée côté serveur : aucune requête mobile ne doit supposer un accès large ; les tests serveur (132) couvrent déjà les politiques.
- Aucun texte en dur : FR/AR dans `lib/l10n/`.
- Montants/note : `numeric` lus tels quels ; note validée 0–20 avant envoi (contrainte DB en second rempart).
- Pas de secret dans le dépôt (la clé publishable est publique par conception).
- Un écran = une responsabilité ; view models testés avec des repositories fictifs.

## Tâches

### Tâche 1 — SDK, scaffold et socle
- [x] Installer le SDK Flutter stable (fait : 3.50.3, `C:\Users\saadr\flutter`, PATH utilisateur).
- [x] `flutter create mobile --org ma.crmecoles --project-name crm_ecoles_mobile --platforms android,ios,web` dans le dépôt ; `flutter pub add supabase_flutter provider` (+ `material_ui`, `flutter_localizations`).
- [x] Socle : config Supabase (`lib/config/`, dart-define `env.json` non suivi + `env.example.json`), thème white label (`parseColorHex` + fallback émeraude web), localisation FR/AR + RTL (`lib/l10n/strings.dart`, tables à clés typées `Str`), routage d'auth (config manquante → splash → login → gate écoles → accueil selon rôles).
- [x] Tests verts : `flutter analyze` (0 problème), `flutter test` (26), `flutter build web --dart-define-from-file=env.json`.
- [x] Commit `chore: flutter mobile scaffold`.
- Note Flutter 3.50 : `package:flutter/material.dart` est déprécié au profit de `package:material_ui/material_ui.dart` (bibliothèque Material officielle, réexporte `flutter/widgets.dart`) ; l'app utilise `material_ui` directement. `GlobalMaterialLocalizations.delegates` (pluriel) couvre Material + widgets + Cupertino.

### Tâche 2 — Authentification et coque (fusionnée avec la tâche 1 : le routage n'a pas de sens sans écrans)
- [x] Écran de connexion (e-mail/mot de passe, validation, erreurs traduites `AuthException` → « incorrect », autres → générique, session persistée par `supabase_flutter`) ; sélecteur d'école (`SupabaseSchoolRepository`, mêmes requêtes que le web `listMySchools`, RLS) ; accueil par rôles (chips de rôles, cartes d'espaces enseignant/enfants/moi selon rôles, message « web » sinon) ; white label (nom, logo `Image.network` avec repli, couleur primaire de l'école choisie) ; FR/AR avec bascule (RTL via `Directionality` + locale MaterialApp).
- [x] Tests (26 au total, repositories/services fictifs) : parité des tables FR/AR, parseur de couleurs, contrôleur d'auth (stream asynchrone), formulaire de connexion (validation, succès, erreurs, bascule), sélecteur (rendu + sélection), accueil (rôles/espaces/callbacks), écran config manquante.
- [x] Commit `feat: mobile auth, school picker and shell`.

### Tâche 3 — Suivi parent et élève
- [x] Repositories (`lib/data/student_progress_repository.dart`) : enfants d'un parent (`student_guardians` + embed `students`, filtré école), fiche de l'élève (`findSelf` via `user_id`), absences, notes, devoirs des classes de l'élève (RLS `is_parent_of_class`/`is_student_in_class` filtre déjà les lignes), année en cours, résumé de bulletin (RPC `bulletin_subjects`/`bulletin_absences` — contrôles internes RLS conformes parent/élève), moyenne générale pondérée + formatage des notes côté Dart (pur, testé).
- [x] Écrans : `ChildrenScreen` (liste des enfants → suivi) et `StudentProgressScreen` (onglets Absences / Notes / Devoirs / Bulletin avec sélecteur de semestre) — utilisé par le parent (enfants) et l'élève (soi-même) ; cartes d'espaces de l'accueil rendues actives (enseignant : encore inerte jusqu'à la tâche 4) ; repository fourni par `Provider` à la racine.
- [x] Tests (44 au total) : `progress_test` (moyenne pondérée, arrondis, formatage), `children_screen_test` (liste, navigation, vide, erreur), `student_progress_screen_test` (onglets, badges, bulletin + semestre, vides, absence d'année, erreur).
- [x] Commit `feat: mobile parent and student views`.

### Tâche 4 — Espace enseignant
- [x] Repositories d'écriture (`lib/data/teacher_repository.dart`) : classes de l'école, élèves inscrits d'une classe, saisie d'absences (suppression du jour puis insertion — remplace la journée), saisie de note (validateurs purs `validateGradeInput`/`parseDecimal` testés), liste des notes récentes d'une classe, création de devoir, liste des devoirs. `recorded_by`/`created_by` depuis la session ; RLS + triggers + audit appliquent les règles côté serveur.
- [x] Écrans : `TeacherClassesScreen` (liste → détail) et `TeacherClassScreen` (onglets Absences avec chips absent/justifié par élève + `DateField` (showDatePicker) / Notes formulaire + notes récentes / Devoirs formulaire + liste) ; carte « Espace enseignant » de l'accueil active ; `TeacherRepository` fourni par `Provider`.
- [x] Tests (62 au total) : `teacher_repository_test` (validateurs, parse décimal avec virgule française), `teacher_classes_screen_test` (liste, navigation, vide, erreur), `teacher_class_screen_test` (saisie absences via date picker, validation + enregistrement note, notes récentes, création + liste devoirs, erreurs).
- [x] Commit `feat: mobile teacher workspace`.

### Tâche 5 — Vérification finale
- [x] `flutter analyze` (0 problème), `flutter test` (62/62), `flutter build web --dart-define-from-file=env.json` verts ; récapitulatif ; reports : builds appareil (Android Studio à installer), FCM/lot 3c, emploi du temps, affectation enseignant-classe.