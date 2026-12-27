# Lot 9 — Onboarding personnel (inviter / révoquer des membres)

**Goal:** combler le gap bloquant — `inviteMember` (lib, lot 1) n'était câblé à aucune action/UI : impossible d'ajouter un enseignant ou membre du personnel via l'app. Cela bloquait toute la chaîne enseignant (8a affectations sans personne, 8b/8c mobile sans compte).

**Périmètre**

- **Direction seule** gère le personnel : inviter un membre par email + rôle, lister les membres, révoquer une affiliation.
- Rôles invitées : `direction`, `secretariat`, `comptable`, `enseignant` (pas `parent`/`eleve` — ceux-ci viennent des inscriptions/tuteurs).
- Révocation : suppression de la membership ; le trigger `protect_last_direction` interdit de révoquer le dernier compte direction ; `memberships_audit` journalise.

## Hypothèses explicites

- `inviteMember` (existant) réutilise le compte ou envoie une invitation Supabase ; la livraison email dépend du SMTP Supabase (config infra, hors code).
- Un membre ne peut pas se révoquer lui-même (bouton masqué pour soi) — évite le verrouillage accidentel ; le dernier direction est de toute façon protégé par le trigger.
- La révocation ne supprime pas les `class_teachers` orphelins (FK sur `auth.users`, pas sur `memberships`) ; ré-inviter restaure l'accès. Sans impact sécurité (RLS par rôle).
- Libellés de rôles réutilisés depuis `schools.roles` (pas de duplication sous `admin`).

## Tâches

### Tâche 1 — Lib + actions
- [x] `lib/server/invite.ts` : `removeMember(callerId, schoolId, membershipId)` (direction seule ; `member_not_found` ; mappe `last_direction`).
- [x] `actions.ts` : `inviteMemberAction` (valide rôle ∈ staff) + `removeMemberAction` ; KNOWN_ERRORS `member_not_found`, `last_direction` ; `STAFF_ROLES`.

### Tâche 2 — UI
- [x] `app/[locale]/schools/[schoolId]/staff/page.tsx` : page direction-seule (gate `roles.includes('direction')`) — liste des membres (email résolu via `getUserEmails` + rôle) avec révocation, + formulaire d'invitation (email + rôle).
- [x] `school-shell.tsx` : section `staff` + nav (direction seule).
- [x] `messages/fr.json` + `ar.json` : `admin.nav.staff`, `admin.staff.*`, success `memberInvited`/`memberRemoved`, errors `member_not_found`/`last_direction`.

### Tâche 3 — Tests & vérification
- [x] `tests/staff.test.ts` (6) : enseignant/sekritariat ne peuvent pas révoquer (`forbidden`) ; dernier direction protégé (`last_direction`) ; affiliationcross-école + inexistante → `member_not_found` ; direction révoque un enseignant (et il perd l'accès).
- [x] Non-régression `invite.test.ts` (5/5). `tsc` + `eslint` + `next build` (route `/staff` ✓).
- [x] **Vérification live** : page `/fr/schools/<id>/staff` rendue 200 (direction), titre « Personnel », email du membre résolu, formulaire « Inviter un membre », libellé « Direction ».
- [x] Commit `feat: staff onboarding (lot 9)`.

## Débloque

Direction peut maintenant inviter des enseignants → ceux-ci se connectent (mobile) → affectations 8a possibles → cloisonnement 8b/8c effectif. La chaîne enseignant est bout-en-bout exploitable.