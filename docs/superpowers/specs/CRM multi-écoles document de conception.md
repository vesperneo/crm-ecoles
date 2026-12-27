# CRM multi-écoles : document de conception

Dec 17, 2026 · @Saad Rachid

## Objectif et périmètre

Un SaaS qui gère les admissions, la scolarité et la communication avec les parents pour plusieurs écoles primaires et collèges. Hypothèse : des écoles privées au Maroc.

**Version 1 :** admissions, élèves et familles, classes et emploi du temps, absences, notes et bulletins, devoirs, frais et reçus, notifications.

**Hors version 1 :** transport, cantine, bibliothèque, paiement en ligne, lycée.

**Réussite :** 2 écoles pilotes utilisent le système au quotidien pendant un trimestre, sans aucune fuite de données entre écoles.

## Approches et choix

| Approche | Avantage | Inconvénient | Décision |
| --- | --- | --- | --- |
| A. Base partagée avec `school_id` et Row Level Security | Coût bas, une seule mise à jour | Une règle erronée peut exposer des données | **Retenue** |
| B. Une base par école | Isolation forte | Coût et maintenance par client | Écartée |
| C. Odoo ou OpenEduCat | Lancement plus rapide | Personnalisation et mobile limités | Écartée |

## Rôles et modules

| Rôle | Peut faire | Interface |
| --- | --- | --- |
| Super-admin (éditeur) | Créer, activer, suspendre les écoles ; gérer les abonnements | Web |
| Direction | Tableau de bord, validation des bulletins, réglages de l’école | Web |
| Secrétariat | Admissions, inscriptions, dossiers | Web |
| Comptable | Frais, échéances, reçus, impayés | Web |
| Enseignant | Absences, notes, devoirs de ses classes | Mobile et web |
| Parent | Suivre ses enfants, recevoir les notifications | Mobile |
| Élève (collège) | Emploi du temps, devoirs, notes | Mobile |

Chaque école règle son logo, ses couleurs, ses niveaux, ses frais et son barème. Une seule application mobile sert toutes les écoles.

## Architecture et base de données

| Couche | Choix |
| --- | --- |
| Web | Next.js |
| Mobile | Flutter (Android et iOS) |
| Backend | Supabase : PostgreSQL, authentification, fichiers, fonctions |
| Notifications | Firebase Cloud Messaging |
| Langues | Français et arabe (droite à gauche) |

| Table | Contenu |
| --- | --- |
| `schools` | École, réglages, abonnement |
| `memberships` | Utilisateur, école, rôle |
| `students`, `guardians` | Élèves et lien avec les parents |
| `academic_years`, `classes`, `enrollments` | Années, classes, inscriptions |
| `leads` | Prospects et suivi des admissions |
| `attendance`, `grades`, `homework` | Suivi scolaire |
| `invoices`, `payments` | Frais et encaissements |
| `messages`, `audit_log` | Communication et traçabilité |

Toute table liée à une école porte un `school_id`. Un utilisateur peut appartenir à plusieurs écoles.

## Sécurité et conformité

- Row Level Security activée sur toutes les tables, avec refus par défaut
- Tests automatiques : une école ne lit ni ne modifie les données d’une autre ; un parent ne voit que ses enfants
- Fichiers séparés par école, avec les mêmes règles d’accès
- Journal des actions sensibles (notes, paiements, suppressions)
- Sauvegardes quotidiennes et restauration testée
- Démarches auprès de la CNDP (loi 09-08), dont le transfert de données hors du Maroc si l’hébergement est à l’étranger
- Contrat de traitement des données avec chaque école

## Planning

Environ 8 à 10 mois (estimation) avec 2 développeurs et 1 designer.

| Phase | Mois | Livrable |
| --- | --- | --- |
| 1. Entretiens avec 5 à 10 directeurs, 2 pilotes | 1 | Besoins validés |
| 2. Maquettes et prototype | 2 | Parcours testés |
| 3. Socle : écoles, rôles, sécurité | 3 | Isolation testée |
| 4. Élèves, classes, admissions | 4 | Web utilisable |
| 5. Absences, notes, devoirs, application mobile | 5 à 6 | Version parents et profs |
| 6. Frais, super-admin, import Excel | 7 | Version vendable |
| 7. Tests, conformité, pilote | 8 à 10 | Lancement |

Le pilote et le lancement doivent être calés sur le calendrier scolaire.

## Points à valider

- [ ] Les écoles visées sont-elles privées et au Maroc ?
- [ ] Quel budget et quelle équipe de développement ?
- [ ] Quel prix par élève et par an les écoles acceptent-elles ?
- [ ] Quels échanges avec Massar sont nécessaires (saisie manuelle ou export) ?
