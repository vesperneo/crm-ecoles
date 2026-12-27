# Lot 14 — Notifications mobiles (parents / élèves / enseignants)

**Goal** : fermer la boucle du lot 13 — les notifications `bulletin_validated` (parents) et `payment_recorded`/annonces (enseignants) existent en base mais les parents ne les **voient** nulle part (la boîte web est staff-only). Ce lot livre l'**écran mobile notifications** en lecture/lecture-seule via la RLS existante (`notifications_select_own`).

**Hors périmètre (assumé)** : le **push FCM** (token device + envoi) — le plugin `flutter_messaging` exige un `google-services.json` (projet Firebase + credentials réels, à ne pas inventer). Le lot 15 (FCM) s'appuiera sur cet écran et la table `notifications` telle quelle. L'in-app sans push = rafraîchissement à l'ouverture (pattern déjà utilisé par les autres écrans).

**Périmètre**

- `mobile/lib/data/notification_repository.dart` : `NotificationItem` + `NotificationRepository` (listNotifications / markRead / markAllRead) — accès direct client utilisateur (RLS `select own` + `update own`, déjà en place lot 12 ; **aucune migration**).
- `mobile/lib/screens/notifications_screen.dart` : liste (titre, corps, date, libellé de type, badge « Non lue »), tap → marque lu, « Tout marquer lu » si non-lues, états vide/erreur/retour.
- `home_screen.dart` : carte « Notifications » pour les rôles mobiles (`parent`, `eleve`, `enseignant`) — le message « web-only » pour direction/secrétariat/comptable seul est préservé (test existant).
- `app.dart` : provide `NotificationRepository` + navigation.
- `strings.dart` : titres/badges/types FR-AR ; `fakes.dart` : fake repository ; tests widget.

**Hypothèses explicites**

- Tap sur une notification non lue = la marque lue (UX mobile standard) ; persistance via `update read_at` (RLS own) puis rechargement.
- Libellés de type v1 : `announcement` → « Annonce », `bulletin_validated` → « Bulletin validé », `payment_recorded` → « Paiement » ; type inconnu = valeur brute (pas de crash).
- Pas de badge compteur sur l'icône home (pas de polling en arrière-plan en v1 — le push FCM lot 15 couvrira l'absence).
- Les rôles web-only (direction/secrétariat/comptable) gardent leur boîte web ; pas de carte mobile pour eux (cohérent spec : direction = web).

## Tâches

### Tâche 1 — Repository + écran
- [x] `notification_repository.dart` : `NotificationItem` (+`copyWith`, `isUnread`) + `NotificationRepository` + implémentation Supabase (client utilisateur, RLS own ; `isFilter('read_at', null)` pour markAll).
- [x] `notifications_screen.dart` : liste (titre gras si non lue, corps, « Type · date », badge pilule « Non lue »), tap → markRead + rechargement, « Tout marquer lu » si non-lues, hint, états vide/erreur+retry/chargement.
- [x] `home_screen.dart` : carte « Notifications » (icône `notifications_outlined`) pour `parent`/`eleve`/`enseignant` uniquement — message « web-only » préservé pour le staff web.
- [x] `app.dart` : `SupabaseNotificationRepository` fourni + navigation `NotificationsScreen`.
- [x] `strings.dart` : 8 clés FR/AR (titre, vide, tout marquer lu, badge, hint tap, 3 types + fallback brut).

### Tâche 2 — Tests
- [x] `fakes.dart` : `FakeNotificationRepository` (items mutables simulant le serveur, `markReadCalls`/`markAllCalls` tracés) + `buildNotification`.
- [x] `notifications_screen_test.dart` — **6 tests** : liste (titre/corps/type·date/badge/compteur), tap non-lue → markRead + badge disparaît, tap lue → no-op, « Tout marquer lu » (2 badges → 0), vide, erreur + retry.
- [x] `home_screen_test.dart` : carte présente pour parent+eleve ; absente pour direction/secrétariat (web-only conservé).
- [x] `flutter analyze` 0 ✓ · `flutter test` **77/77** ✓ (70 précédents + 7 nouveaux).
- [x] Commit `feat: mobile notifications screen (lot 14)`.

## Limites connues

- Pas de push : rafraîchissement à l'ouverture de l'écran (pas de badge home, pas de son) — le lot 15 (FCM) ajoute `device_tokens` + sender + déclenchement à l'insertion.
- Pas de pagination (50 plus récentes, comme le reste de l'app).
- Les rôles web-only (direction/secrétariat/comptable) n'ont pas de carte mobile — leur boîte reste le web (lot 12).

## Débloque

Les parents reçoivent visiblement les bulletins validés de leurs enfants (fin du « notifications invisibles » du lot 13) ; le lot 15 (push FCM) n'aura plus qu'à ajouter `device_tokens` + sender + déclenchement à l'insertion.