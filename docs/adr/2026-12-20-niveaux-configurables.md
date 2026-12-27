# ADR — Niveaux configurables par école

**Statut : ACCEPTÉ** (2026-12-20) — arbitrage utilisateur :

- **D1 = par école** → Option A, phasée 10a/10b/10c.
- **D2 = maternelle OUI** → ajout du cycle `maternelle` à l'enum `education_cycle`.
- **D3 = « compétences maternelle » HORS périmètre** → lot pédagogique séparé plus tard.
- **D4 = défaut « les deux »** (marocain `1AP–6AP` + français `CP–CM2` + maternelle `TPS/PS/MS/GS` + collège `1AC–3AC`), fourni **en code** au lot 10b (`listSchoolLevels` → lignes `school_levels` sinon défaut). **Pas de seed en migration** (éviter de semer les dizaines d'écoles de test) ; la table est créée vide.

**Date : 2026-12-20** — Lot : 10

**Lot 10a — FAIT** (commit `0ec1ae5`) : migration `0020_school_levels.sql` (`ALTER TYPE education_cycle ADD VALUE IF NOT EXISTS 'maternelle'` + table `school_levels` + RLS select=membres / écriture=direction+secrétariat) + `tests/school_levels.test.ts` (7/7). Table créée **vide**.

**Lot 10b — FAIT** (commit `b3696d3`) : maternelle + défauts « les deux » dans `LEVELS_BY_CYCLE` ; helper `listSchoolLevels` (catalogue école sinon défauts) ; `parseCycle` + import acceptent maternelle.

**Lot 10c-i — FAIT** (commit `f4566b6`) : pages students/classes/admissions lisent `listSchoolLevels` (dropdowns par école).

**Lot 10c-ii — FAIT** (commit `b554415`) : UI gestion « Niveaux » (`/levels`, direction+secrétariat) — initialiser depuis défauts / ajouter / activer-désactiver / supprimer. Vérifié live (état non initialisé : aperçu défaut + bouton).

**État de cohérence après 10c-ii** : niveaux **par défaut** (maternelle + `1AP–6AP` + `CP–CM2` + `1AC–3AC`), **retrait** et **désactivation** fonctionnent de bout en bout. En revanche les **actions** (`createStudent`/`createClass`/`createLead`) dérivent le cycle via `cycleForLevel` **global** et l'**import** valide contre le défaut global → un niveau **personnalisé nouveau** (hors défauts) apparaît dans les dropdowns mais est **rejeté à la création**.

**Lot 10c-iii — FAIT** (commit `b810d20`) : les actions `createStudent`/`createClass`/`createLead` résolvent le cycle via `cycleForLevelIn(catalog, level)` (catalogue école via `listSchoolLevels`) au lieu de `cycleForLevel` global → **niveaux personnalisés fonctionnent à la création** (formulaires UI). Helper `cycleForLevelIn` + test unitaire.

**Limite restante — import CSV** : `parseStudentsCsv`/`validateStudentPayload`/`importStudents` valident encore le niveau contre le défaut **global** `LEVELS_BY_CYCLE` → un niveau personnalisé **nouveau** importé en CSV est rejeté (les niveaux par défaut et le cycle maternelle passent). Pour le permettre : propager un `catalog` optionnel à travers ces fonctions + le résoudre dans `parseImportAction`/`confirmImportAction`/`importStudents` (lot 10c-iv éventuel).

## Contexte

**État actuel (vérifié dans le code + migrations)**

- `level` est du **texte libre** en base (`students.level`, `classes.level`, `leads.desired_level` : `text not null check (btrim(level) <> '')`). Aucun CHECK/enum ne borne les valeurs — les tests utilisent déjà `CE1`/`CP` (noms français) alongside `1AP`/`4AP` (noms marocains).
- `cycle` est un **enum** `public.education_cycle ('primaire','college')` (0004), stocké sur `students`, `classes`, `leads`.
- `LEVELS_BY_CYCLE` (`lib/levels.ts`) est **codé en dur** : primaire `1AP–6AP`, collège `1AC–3AC`. Il ne contraint que les **dropdowns UI** (students/classes/admissions) et la **validation de l'import CSV** — pas la base.
- Trigger `validate_enrollment_level` : le couple (cycle, level) de l'élève doit égaler celui de la classe.
- Règle métier : **seul le collège a un compte** élève (`check (cycle='college' or user_id is null)` + trigger 0004).

**Conflit de sources**

- **Spec** (`docs/superpowers/specs/…`, l.7/35) : « écoles **primaires et collèges** » ; « chaque école règle son logo, ses couleurs, **ses niveaux**, ses frais et son barème » → niveaux **par école**.
- **AGENTS.md** : « Niveaux configurables **TPS PS MS GS CP CE1 CE2 CM1 CM2 1AC 2AC 3AC**, **compétences maternelle** » → ajoute la **maternelle** + libellés **français** (CP–CM2) + évaluation par compétences en maternelle.
- **Code** : primaire marocain `1AP–6AP` + collège `1AC–3AC`, pas de maternelle.

→ La cible exacte (maternelle ? système marocain vs français ?) est **ambiguë** et doit être tranchée.

## Décisions à arbitrer

- **D1 — Par école ou global ?** La spec exige « chaque école règle ses niveaux » → **par école**. (Recommandé : par école.)
- **D2 — Maternelle ?** Ajouter un cycle `maternelle` (TPS/PS/MS/GS) ? La spec document ne la mentionne pas, AGENTS.md oui. Impact : enum + la règle « seul le collège a un compte » resterait cohérente (élève maternelle sans compte ; les parents passent par le lien tuteur).
- **D3 — « compétences maternelle » ?** L'évaluation maternelle par compétences (pas de notes /20) est un **modèle pédagogique distinct** — gros sous-lot. Recommandé : **hors périmètre** du lot niveaux (lot séparé plus tard).
- **D4 — Libellés par défaut ?** Si niveaux par école, le système de libellés devient un **défaut semé** que chaque école adapte. Quel défaut : marocain (`1AP–6AP`), français (`CP–CM2`), ou les deux proposés ?

## Options de modélisation

- **Option A — Catalogue par école (recommandée, conforme spec)**
  Nouvelle table `school_levels(id, school_id, cycle, label, position, is_active)` + RLS. Les dropdowns (students/classes/admissions) et la validation d'import lisent le catalogue de **l'école** au lieu de `LEVELS_BY_CYCLE`. Page de gestion « Niveaux » (direction) pour CRUD/order/désactiver. `level` reste du texte sur students/classes, validé **applicativement** contre le catalogue (le trigger d'cohérence élève/classe est conservé). Migration : création + **seed d'un défaut par école existante**.
  *Impact* : nouvelle table + RLS ; UI de gestion ;Students/classes/admissions/import à brancher sur le catalogue ; décision enum (D2) ; backfill. **Lot moyen-gros**, à phaser.

- **Option B — Liste globale étendue (non conforme)**
  Étendre `LEVELS_BY_CYCLE` (ajout maternelle + libellés), toujours global. **Ne respecte pas** « chaque école règle ses niveaux ». Petit lot. Recommandé seulement si la spec « par école » est relâchée.

- **Option C — Catalogue + seed, sans UI de gestion (incrémentale)**
  Option A côté données (table + seed défaut + branchement app) mais **sans** page de gestion (les écoles ne personnalisent pas encore). Partiellement conforme ; permet de débloquer D2/maternelle + le branchement app, la gestion venant en 2e temps.

## Phasage proposé (si Option A)

- **Lot 10a** — Migration : table `school_levels` + RLS + seed défaut par école existante + (si D2) ajout du cycle `maternelle` à l'enum (attention : `ALTER TYPE … ADD VALUE` hors transaction). Helper serveur `listSchoolLevels(schoolId)`.
- **Lot 10b** — Branchement app : dropdowns students/classes/admissions + validation import lisent le catalogue de l'école (repli sur défaut si catalogue vide).
- **Lot 10c** — UI de gestion « Niveaux » (direction) : CRUD/order/désactiver.
- **Lot ultérieur (si D3)** — Évaluation par compétences maternelle.

## Recommandation

**Option A**, phasée 10a→10b→10c, avec **D1 = par école**, **D2 = maternelle OUI** (AGENTS.md l'exige explicitement ; la règle « collège seul a un compte » reste cohérente), **D3 = hors périmètre** (lot compétences séparé), **D4 = défaut marocain `1AP–6AP` semé, mais chaque école adapte** (le catalogue permet CP–CM2 etc. sans code).

> Si l'utilisateur préfère la spec document stricte (« primaires et collèges », sans maternelle), alors D2 = NON et le lot 10a est allégé (pas de changement d'enum).

## Impact non-régression

- `level` restant du texte libre : **aucune migration de données forced** ; le seed du catalogue ne modifie pas les valeurs existantes.
- Import CSV : validation à basculer du global vers le catalogue école (risque : imports existants avec des libellés hors catalogue → message d'erreur clair à prévoir).
- Tests : les fixtures utilisent des libellés libres (CE1/CP/4AP/1AC) — le branchement « catalogue » ne doit pas casser les inserts directs admin (la validation catalogue est applicative, pas en base).