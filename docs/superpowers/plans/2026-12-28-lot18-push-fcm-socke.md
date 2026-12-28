# Lot 18 — Push FCM : socle device tokens + abstraction sender (mock dev)

**Goal** : construire **tout le socle du push** vers le mobile (parents/élèves/enseignants) — la dernière brique du spec v1 (« notifications ») — **jusqu'au bout de ce qui est possible sans credentials Firebase**. Conformément à la discipline projet (*mock clairement marqué pour dev, sandbox avant prod ; ne jamais inventer de credentials*), le **sender réel FCM est remplacé par un mock dev explicite**, l'architecture étant prête à brancher le vrai sender dès les credentials fournis.

**Ce qui est RÉEL (fonctionne maintenant)**

- Table `device_tokens` + RLS (un utilisateur gère SES tokens).
- Enregistrement / suppression de token (routes `app/api/device-tokens`, gate session).
- Abstraction `PushSender` + fabrique `getPushSender()`.
- Câblage best-effort : une notification créée déclenche un push vers les destinataires (inerte en dev : pas de tokens réels + sender mock).

**Ce qui est MOCK / BLOQUÉ (nécessite Firebase)**

- `DevPushSender` : log l'intention, **ne pousse rien**. Clairement marqué.
- Le vrai `FcmPushSender` (firebase-admin) + `google-services.json`/`GoogleService-Info.plist` + plugin `flutter_messaging` côté mobile : **bloqués sans projet Firebase**.

## Tâches

### Tâche 1 — Migration
- [ ] `0025_device_tokens.sql` : table `device_tokens(user_id, platform, token, ...)` unique `(user_id, token)` + RLS `for all` (own tokens) + grants. Application via `scripts/apply-migration.mjs`.

### Tâche 2 — Push lib
- [ ] `lib/server/push.ts` : `PushSender` (interface), `DevPushSender` (mock marqué), `getPushSender()` (fabrique ; TODO FCM réel), `registerDeviceToken` (insert + 23505 idempotent — évite le quirk upsert/RLS), `removeDeviceToken`, `listDeviceTokensByUsers` (service role), `pushToUsers` (best-effort).

### Tâche 3 — Routes + câblage
- [ ] `app/api/device-tokens/route.ts` : `POST` (enregistrer) + `DELETE` (retirer), gate session (401 sinon).
- [ ] `lib/server/notifications.ts` : `insertNotifications` déclenche `pushToUsers` best-effort après insert.

### Tâche 4 — Tests & vérification
- [ ] `tests/device-tokens.test.ts` : RLS own-CRUD + isolement cross-user ; enregistrement idempotent.
- [ ] `npx vitest run tests/device-tokens.test.ts` + non-régression `tests/notifications.test.ts` · `tsc` · `lint` · `build`.
- [ ] Commit `feat: FCM push foundation — device tokens + sender abstraction (lot 18)`.

## Go-live (quand credentials Firebase fournis)

1. Projet Firebase → clé de service (JSON) ; env serveur `FIREBASE_PROJECT_ID`, `FIREBASE_CLIENT_EMAIL`, `FIREBASE_PRIVATE_KEY`.
2. `npm i firebase-admin` ; implémenter `FcmPushSender` (FCM v1 `projects/{pid}/messages:send`) dans `lib/server/push.ts` ; `getPushSender()` le renvoie si env présent, sinon `DevPushSender`.
3. Mobile : `flutter_messaging` + `google-services.json` (Android) / `GoogleService-Info.plist` (iOS) ; obtenir le token FCM → `POST /api/device-tokens` au login ; `DELETE` au logout.
4. Web (optionnel) : firebase JS SDK → token → même route.
5. Retirer le mock ; tests en sandbox FCM avant prod.

## Débloque

Dès les credentials : le push parent « bulletin validé » / annonce devient réel sans toucher au reste (table, enregistrement, câblage déjà en place).