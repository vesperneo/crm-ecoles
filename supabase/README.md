# Supabase local

Configuration Supabase locale (Docker) du projet CRM Écoles : `config.jsonc`,
migrations incrémentales dans `migrations/`. Aucun projet hébergé n'est utilisé.

## Commandes

Depuis la racine du dépôt :

```bash
npm run db:start   # démarre la stack et applique les migrations
npm run db:status  # URLs, clés et état des conteneurs
npm run db:up      # applique les migrations en attente
npm run db:reset   # LOCAL uniquement : rejoue toutes les migrations (efface les données locales)
npm run db:stop    # arrête la stack (volume de données conservé)
npm run seed:demo  # école + 4 comptes synthétiques pour la démo locale (idempotent, local uniquement)
```

Si `supabase` n'est pas résolu, utiliser `npx supabase <commande>` (CLI 3.8.0
en devDependency).

## Ports (5632x)

Les ports par défaut 5432x sont décalés à 5632x dans `config.jsonc` car
Windows Hyper-V/WinNAT réserve 54172-54881 sur ce poste. Vérifier avec :

```powershell
netsh interface ipv4 show excludedportrange protocol=tcp
```

| Service | Port |
|---|---|
| API (Kong : REST, Auth, Storage, GraphQL) | 56321 |
| PostgreSQL | 56322 |
| Studio | 56323 |
| Mailpit (web) | 56324 |
| Analytics | 56327 |
| Pooler (désactivé) | 56329 |
| Shadow DB (db diff) | 56320 |

## Configuration notable

- `db.major_version: 17`
- `db.seed.enabled: false` : pas de `seed.sql`, les fixtures synthétiques sont
  créées par les suites Vitest et Playwright ; le jeu de démonstration local
  est créé à la demande par `scripts/seed-demo.mjs` (`npm run seed:demo`).
- `auth.site_url: http://127.0.0.1:3000` et redirections
  `http://localhost:3000`, `http://127.0.0.1:3100` (e2e).
- `storage` : bucket privé `message-attachments` créé par la migration
  `0032_message_attachments.sql`.

`.temp/` contient l'état local de la CLI (ignoré par git). Ne jamais committer
de secrets ni le volume Docker.

## Clés locales

Les clés sont les clés de démonstration fixes de la CLI Supabase
(`supabase status -o env` / `npm run db:status`) :

- publishable / anon : clé publique, protégée par RLS ;
- service_role / secret : **serveur uniquement**.

Voir le README racine pour `.env.local`, `.env.test` et `mobile/env.json`.
