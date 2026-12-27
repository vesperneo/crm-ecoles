# Runbook — Sauvegardes et restauration

**Périmètre :** projet CRM Écoles (Supabase hébergé). Objectif : l'exigence de la spec « Sauvegardes quotidiennes et restauration testée » avant tout pilote.

**État — à lire d'abord :** en l'état actuel (projet Supabase hébergé, migrations appliquées via l'API Management, aucun mot de passe de base de données configuré dans le dépôt), **aucune sauvegarde automatique n'est garantie**. Ce runbook décrit l'état cible et les actions requises ; il doit être complété (responsables, dates) avant le pilote.

## 1. Options de sauvegarde (à décisionner avant pilote)

1. **Plan Supabase avec sauvegardes** (option la plus simple) : vérifier le plan actuel du projet ; les plans payants offrent sauvegardes quotidiennes et restauration par point dans le temps (PITR). Action : confirmer le plan et activer la rétention adaptée.
2. **Export SQL périodique** (si le plan hérité ne suffit pas) : créer une connexion directe à la base (chaîne de connexion + mot de passe DB, stockée hors git), puis tâche planifiée (`pg_dump` ou `supabase db dump`) vers un stockage chiffré — idéalement une localisation compatible avec la contrainte d'hébergement CNDP (loi 09-08).
3. **Export par école** (portabilité — voir section 4) : script dédié exportant toutes les tables d'une école (`school_id`), à construire sur le modèle de `scripts/apply-migration.mjs` (client admin + API).

## 2. Test de restauration (trimestriel)

1. Choisir une sauvegarde datée.
2. La restaurer dans un projet Supabase de test (ou localement : `supabase start` + migrations + dump).
3. Vérifier au minimum :
   - comptages de lignes des tables clés : `schools`, `memberships`, `students`, `enrollments`, `invoices`, `payments`, `audit_log` ;
   - RLS activée sur toutes les tables (un compte de test ne voit que son école) ;
   - connexion applicative OK (`anon` + `service_role`), migration la plus récente présente.
4. Consigner la ligne dans le journal (section 5).
5. En cas d'échec : corriger avant le cycle suivant, et ne pas engager de pilote sur une sauvegarde non testée.

## 3. Fréquences et responsables

| Action | Fréquence | Responsable |
|---|---|---|
| Sauvegarde automatique (option 1 ou 2) | quotidienne | à désigner (opérateur plateforme) |
| Test de restauration | trimestriel (premier : avant pilote) | à désigner |
| Export par école | à la demande (résiliation, CNDP) | à désigner |
| Revue de ce runbook | à chaque lot ou incident | équipe projet |

## 4. Export par école (loi 09-08 / contrats)

À la résiliation ou sur demande d'une école : exporter **toutes** ses données — tables portant `school_id` (`students`, `guardians`, `student_guardians`, `memberships`, `academic_years`, `classes`, `enrollments`, `leads`, `attendance`, `grades`, `homework`, `bulletins`, `invoices`, `payments`, `audit_log`) + son enregistrement `schools` + les fichiers de stockage de l'école (lot 5b). Format : CSV/JSON par table + manifeste. Transfert sécurisé ; suppression de la production après accusé de réception signé. Le compte super-admin (éditeur) conserve `subscriptions` (côté plateforme).

## 5. Journal des tests de restauration

| Date | Sauvegarde testée | Opérateur | Résultat | Notes |
|---|---|---|---|---|
| — | — | — | — | Premier test à planifier avant pilote |

## 6. Données sensibles

- Aucun PAN/CVV stocké (pas de paiement en ligne en v1 ; encaissements saisis par le personnel).
- Les comptes d'authentification contiennent des e-mails (données personnelles) — leur export/comportement relève de la conformité CNDP (déclaration, transfert hors Maroc si hébergement international).
- Journal d'audit (`audit_log`) : durée de conservation à fixer avec le juridique (recommandation initiale : 3 ans, à valider).