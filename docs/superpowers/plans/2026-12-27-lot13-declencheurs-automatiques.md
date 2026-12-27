# Lot 13 — Déclencheurs automatiques de notifications (in-app)

**Goal** : après le lot 12 (socle in-app + diffusion manuelle), les notifications doivent se créer **elles-mêmes** sur les événements clés. Deux déclencheurs v1, couvrant les deux canaux humains :

1. **Bulletin validé** (direction) → notification aux **responsables légaux** liés à un compte (`guardians.user_id not null`) — l'événement que le spec met au premier plan (« parents : recevoir les notifications »).
2. **Paiement enregistré** (direction/comptable) → notification aux membres **direction + comptable** de l'école (sauf l'encaisseur) — prise de conscience comptable interne.

**Hypothèses explicites**

- **Best-effort** : l'échec d'insertion d'une notification ne fait jamais échouer la validation de bulletin ni l'encaissement (transaction déjà engagée côté métier ; pas de rollback rétroactif). Erreur avalée, documentée ici.
- L'élève de collège (compte propre) n'est **pas** notifié en v1 : son canal = l'app mobile (lot ultérieur avec le push FCM 12b). Seuls les responsables sont notifiés.
- Pas de notification pour la **génération** du bulletin (étape interne) ni pour l'**annulation** d'un paiement (v1 ; lot ultérieur candidate).
- `type` étendu : `bulletin_validated`, `payment_recorded` (la table n'a pas d'enum figé — CHECK non vide, rétrocompatible).
- Pas de migration SQL : la table `notifications` (lot 12) suffit ; `payload jsonb` porte le contexte (bulletin_id, payment_id…).

## Tâches

### Tâche 1 — Lib
- [x] `lib/server/notifications.ts` : `NOTIFICATION_TYPES` += `bulletin_validated`, `payment_recorded` ; type `NotificationInsert` + `insertNotifications(rows)` (insertion service role, zéro ligne = no-op).
- [x] `lib/server/bulletins.ts` : `validateBulletin` — après passage à `validated`, notify best-effort des responsables liés à un compte (`guardians.user_id`), titre « Bulletin validé — {nom} », payload bulletin/student/year/term, `created_by` = validateur. Select enrichi (`student_id, academic_year_id, term`). Idempotence conservée (return anticipé → pas de doublon, testé).
- [x] `lib/server/payments.ts` : `recordPayment` — après insert, notify best-effort direction+comptable hors encaisseur (titre avec numéro de reçu, corps montant+méthode, payload payment/invoice/amount/method/paid_on/receipt_no).

### Tâche 2 — Tests
- [x] `tests/notifications.test.ts` étendu (setup : élève Trigger + responsable lié, élève SansTuteur, année, facture) — **12/12** : `bulletin_validated` au parent (titre, payload, RLS client parent, revalidation sans doublon), élève sans responsable → validation OK + 0 notification (filtre `payload->>student_id`), `payment_recorded` à dirA quand comptA encaisse (corps contient le montant), secrétariat/enseignant non notifiés.
- [x] Non-régression `tests/payments.test.ts` + `tests/bulletins.test.ts` — **26/26** ✓ · `npx tsc --noEmit` ✓ · `npm run lint` ✓ · `npm run build` exit 0 ✓.
- [x] Commit `4692bb8 feat: automatic notification triggers (lot 13)`.

## Limites connues

- Best-effort assumé : échec d'insertion notification = validation/encaissement conservés, notification perdue (pas de table outbox en v1 — candidate si fiabilité critique).
- L'élève de collège (compte propre) n'est pas encore notifié (canal mobile/push — lot 12b).
- Pas de notification pour l'annulation de paiement ni pour la génération de bulletin (v1).
- Affichage mobile des notifications ≠ web : les parents les recevront en base mais l'écran mobile arrive avec le lot 12b (push FCM).

## Débloque

Les parents voient naître des notifications sans action manuelle (prêt pour l'affichage mobile + push FCM du lot 12b) ; la compta est informée des encaissements. Base pour d'autres déclencheurs (absence, nouvelle admission…).