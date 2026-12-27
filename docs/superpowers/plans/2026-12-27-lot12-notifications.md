# Lot 12 — Notifications (socle in-app + diffusion staff)

**Goal** : dernier module v1 du spec (« notifications ») jamais loté. Ce lot livre le **socle in-app** : table `notifications`, diffusion d'annonces par la direction/le secrétariat vers les membres du personnel, boîte de réception web (lecture + marquer lu). Le **push FCM** (parents/mobile) est le lot 12b — il exige un projet Firebase (credentials à ne pas inventer) ; le schéma est neutre vis-à-vis du rôle pour le réutiliser.

**Périmètre**

- Migration `0022_notifications.sql` : table `notifications` (school_id, user_id, type, title, body, payload jsonb, read_at, created_by) + index + RLS.
- **Sécurité** : aucune politique INSERT pour `authenticated` — les notifications sont créées uniquement côté serveur (service role via `lib/server/notifications.ts`). Chaque membre lit et marque **ses propres** notifications (UPDATE) ; trigger `protect_notification_content` : seul `read_at` évolue (contenu immuable). Pas de DELETE côté membre.
- Lib serveur : `broadcastNotification` (direction+secrétariat ; destinataires = rôles staff ; expéditeur exclu ; déduplication multi-rôles), `listMyNotifications`, `markNotificationRead` (idempotent, `notification_not_found`), `markAllNotificationsRead`.
- Web : page `/notifications` (nav visible par tout le personnel web) — liste avec badge « non lue », marquer lu / tout marquer lu ; formulaire de diffusion (direction+secrétariat) : titre, message, destinataires (tous ou un rôle).
- Messages FR/AR + erreurs `notification_not_found` + succès `notificationSent`/`notificationRead`/`allNotificationsRead`.

**Hypothèses explicites**

- Destinataires v1 : les **rôles staff** (`direction`, `secretariat`, `comptable`, `enseignant`). Les parents/élèves sont hors périmètre web (leur canal = push FCM, lot 12b) mais la table les accepte déjà (`user_id` neutre).
- L'expéditeur ne reçoit pas sa propre annonce.
- Pas de suppression par le destinataire (journal conservé) ; `read_at` suffit.
- `type` = `announcement` pour l'instant (enum ouvert via CHECK non vide) ; `payload` jsonb réservé aux liens profonds futurs.
- Le push FCM (device tokens + sender) est **hors lot** : credentials Firebase réels requis, mock à marquer clairement si dev avant sandbox.

## Tâches

### Tâche 1 — Migration
- [x] `supabase/migrations/0022_notifications.sql` — appliquée via `scripts/apply-migration.mjs` (projet hébergé). Grant `select, update` seulement (pas d'INSERT) + RLS + trigger `protect_notification_content` (`notification_immutable`, errcode 23514).

### Tâche 2 — Lib + actions
- [x] `lib/server/notifications.ts` : `NOTIFICATION_TYPES`, `broadcastNotification` (expéditeur exclu, déduplication multi-rôles via Set, cibles `all`|rôle staff, bornes titre 200 / message 2000), `listMyNotifications`, `markNotificationRead` (idempotent, `notification_not_found`), `markAllNotificationsRead`.
- [x] `actions.ts` : `broadcastNotificationAction` (ensureStaff direction+secrétariat), `markNotificationReadAction`, `markAllNotificationsReadAction` ; KNOWN_ERRORS `notification_not_found`.

### Tâche 3 — UI
- [x] `app/[locale]/schools/[schoolId]/notifications/page.tsx` : boîte de réception (badge compteur non-lues, mise en gras des non-lues, marquer lu / tout marquer lu) + diffusion (direction+secrétariat : titre, message, destinataires tous/rôle).
- [x] `school-shell.tsx` : section `notifications` en tête de nav (tout personnel web).
- [x] `messages/fr.json` + `ar.json` : `admin.nav.notifications`, `admin.notifications.*` (inbox/unread/markRead/broadcast), erreurs `notification_not_found`, succès `notificationSent`/`notificationRead`/`allNotificationsRead`.

### Tâche 4 — Tests & vérification
- [x] `tests/notifications.test.ts` — **9/9** : diffusion tous rôles (sent=3, expéditrice exclue, type/body), ciblage rôle (sent=1), comptable/enseignant `forbidden`, titre vide + cible `parent` `invalid`, RLS lecture soi-même, INSERT direct refusé, immuabilité (read_at ok / title `notification_immutable` / ligne d'autrui non modifiable), markRead idempotent + `notification_not_found`, markAllRead.
- [x] `npx tsc --noEmit` ✓ · `npm run lint` ✓ · `npm run build` exit 0 (route `/notifications` ✓).
- [x] Commit `feat: notifications in-app foundation + staff broadcast (lot 12)`.

## Limites connues

- Pas de vérification live navigateur (page rendue via build uniquement ; chaîne couverte par tests d'intégration RLS + lib).
- Pas de temps réel (refresh serveur) : la boîte se met à jour au rechargement — le push FCM (lot 12b) couvrira l'absence de polling.
- Aucun déclencheur automatique (bulletin validé, paiement…) : uniquement la diffusion manuelle en ce lot.
- Les parents/élèves n'ont pas encore de boîte in-app (canal prévu : push FCM, lot 12b — credentials Firebase réels requis).

## Débloque

Lot 12b (push FCM parents/mobile) : la table et la lib d'insertion serveur existent déjà ; il ne restera que `device_tokens` + sender + écran mobile. Débloque aussi les déclencheurs automatiques futurs (bulletin validé → parents, paiement → comptable…).