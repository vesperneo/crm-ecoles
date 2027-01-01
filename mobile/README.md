# crm_ecoles_mobile

Application Flutter white label (parents + enseignants) de CRM Écoles. Elle
parle au même backend Supabase que le web, en local par défaut.

## Développement local

1. Démarrer Supabase local à la racine du dépôt : `npm run db:start`
   (API `http://127.0.0.1:56321`, clé publishable affichée par
   `npm run db:status`).
2. Copier `env.example.json` en `env.json` (ignoré par git) et adapter
   l'URL selon la cible :
   - Web (`flutter run -d chrome`), émulateur iOS, bureau : `http://127.0.0.1:56321`
   - Émulateur Android : `http://10.0.2.2:56321` (l'hôte de l'émulateur)
   - Appareil physique : `http://<IP-LAN-du-PC>:56321` (le port doit être
     accessible sur le réseau local).
3. Lancer : `flutter run --dart-define-from-file=env.json`.

Le HTTP en clair n'est autorisé que pour le débogage : manifeste Android de
`debug` (`usesCleartextTraffic`) et `NSAllowsLocalNetworking` dans
`ios/Runner/Info.plist`. Les builds release exigent HTTPS.

## Vérifications

```bash
flutter analyze
flutter test
```

Les tests widget reposent sur des fakes (`test/fakes.dart`) et ne contactent
aucun service.
