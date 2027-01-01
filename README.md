# CRM Écoles

SaaS multi-écoles (Maroc) : admissions, scolarité (élèves, classes, absences, notes, bulletins), facturation. Interface FR/AR (RTL), une instance par école, isolation par Row Level Security.

## Stack

- Next.js 16 (App Router, Cache Components, Server Actions), TypeScript, Tailwind CSS 4
- Supabase : PostgreSQL (RLS), Auth, Storage
- Vitest — tests d'intégration contre un projet Supabase (`.env.test`)
- Playwright — tests e2e Chromium (login FR/AR, shell école, clavier, RTL, 375/768/1024/1440)

## Variables d'environnement

`.env.local` (application, ignoré par git) :

| Variable | Rôle |
|---|---|
| `NEXT_PUBLIC_SUPABASE_URL` | URL du projet Supabase (navigateur + SSR) |
| `NEXT_PUBLIC_SUPABASE_PUBLISHABLE_KEY` | Clé publishable (navigateur + SSR) |
| `SUPABASE_URL` | URL côté serveur (mêmes projet) |
| `SUPABASE_SERVICE_ROLE_KEY` | Clé service — **serveur uniquement**, jamais au navigateur |

Les deux dernières sont requises par les fonctions serveur (`lib/server/admin.ts`) : sans elles, les actions serveur et le détail des bulletins échouent avec « Configuration Supabase serveur manquante ».

`.env.test` (tests) : `SUPABASE_URL`, `SUPABASE_ANON_KEY`, `SUPABASE_SERVICE_ROLE_KEY`, `SUPABASE_ACCESS_TOKEN` (API Management, utilisée par `scripts/apply-migration.mjs`).

## Commandes

```bash
npm run dev        # développement
npm run build      # build de production
npm run lint       # eslint
npx tsc --noEmit   # typecheck
npm test           # vitest run (fichiers séquentiels — voir ci-dessous)
npm run test:e2e   # build + Playwright Chromium (serveur local port 3100)
npm run tokens:sync # régénère design-system/crm-ecoles/tokens.{json,css} depuis app/globals.css
```

Les tests tournent en séquentiel (`vitest.config.ts`) : la suite crée ~80 utilisateurs d'auth par run ; en parallèle, le projet Supabase hébergé atteint son rate limit d'auth. Si un run complet échoue avec « Request rate limit reached », le quota doit récupérer (quelques minutes de repos) : relancer plus tard, ou lancer les fichiers isolément (`npx vitest run tests/<fichier>.test.ts`). Une base Supabase locale (`supabase start`, Docker) supprimerait cette contrainte — pivot à envisager pour la CI.

Les tests e2e Playwright nécessitent Chromium (`npx playwright install chromium`) et les variables Supabase de `.env.local` / `.env.test`. Le setup global crée (ou réutilise) un utilisateur et une école synthétiques (`role = direction`) mémorisés dans `e2e/.auth/fixture.json` (dossier ignoré par git, jamais à committer), se connecte une fois et écrit la session dans `e2e/.auth/state.json`. La session est supprimée en fin de run ; l'école et l'utilisateur de test restent en base, comme pour la suite Vitest, car le garde-fou SQL `last_direction` interdit de supprimer le dernier membre direction d'une école. Supprimer `e2e/.auth/` force la création d'un nouveau fixture. `playwright.config.ts` lance `next build` puis `next start -p 3100` ; un serveur déjà présent sur ce port est réutilisé hors CI. Les tokens de design sont synchronisés depuis `app/globals.css` par `npm run tokens:sync` et contrôlés par `tests/design_tokens.test.ts`.

## Migrations

Les migrations SQL vivent dans `supabase/migrations/` (incrémentales, jamais de reset destructif). Le projet Supabase étant hébergé sans mot de passe DB disponible, `supabase db push` ne sert pas ; appliquer une migration via l'API Management :

```bash
node scripts/apply-migration.mjs supabase/migrations/000X_nom.sql
```

## Sécurité

- RLS activée sur toutes les tables, refus par défaut ; toute table portée par une école a `school_id uuid not null`.
- Un parent ne voit que ses propres enfants ; un élève (collège) que les siennes ; une école ne voit jamais les données d'une autre.
- `service_role` strictement côté serveur ; aucun PAN/CVV ; paiements en décimal.

## Planification

- `docs/superpowers/specs/` — document de conception.
- `docs/superpowers/plans/` — plans par lot (TDD : test rouge → migration → lib → vert → commit).
- Avancement : lots 1–9 ✓ (socle multi-écoles + sécurité, élèves/familles/classes/admissions, absences/notes/devoirs/bulletins, application Flutter parents et enseignants, frais/reçus/abonnements/import Excel, comptabilité, conformité technique, réglages école, emploi du temps web + mobile, affectations enseignants, onboarding personnel) · lot 10 ✓ (niveaux configurables par école + cycle maternelle) · lot 11 ✓ (compétences maternelle : catalogue web, saisie mobile enseignant, bulletin maternelle + vue parent par compétences) · lot 12 ✓ (notifications in-app : diffusion staff + boîte de réception web ; push FCM parents = lot 12b) · lot 13 ✓ (déclencheurs automatiques : bulletin validé → responsables, paiement → direction/comptable) · lot 14 ✓ (écran mobile notifications parents/élèves/enseignants ; push FCM = lot ultérieur) · lot 15 ✓ (console éditeur : nommer le personnel d'une école — débloque l'onboarding des écoles neuves) · lot 16 ✓ (console éditeur : révoquer le personnel — changer un rôle = révoquer + ré-affecter ; montants affichés en dirham marocain MAD) · lot 17 ✓ (export CSV des élèves — miroir de l'import, round-trip testé, premier route `app/api`) · lot 18 ✓ (socle push FCM : table `device_tokens` + RLS, routes d'enregistrement, abstraction `PushSender` avec **mock dev** — le sender réel attend les credentials Firebase, câblage best-effort sur les notifications) · lot 19 ✓ (absences → notification aux responsables, dédup à la ré-enregistrement, best-effort) · lot 20 ✓ (discipline/vie scolaire : incidents de comportement — schéma + RLS + lib + page dédiée formulaire/liste + nav + FR/AR ; notif parent en suivi) · lot 21 ✓ (sanctions & points de comportement : tables + RLS + lib + UI — formulaires, listes, total par élève) · lot 22 ✓ (messagerie parents-enseignants : fils par élève + messages immuables + RLS participants dérivés + lib + page web staff + UI mobile parent/enseignant — conversations, fil, réponse, libellés expéditeurs via RPC `message_thread_participants` ; état lu/non-lu : table `message_reads` + RPC `mark_thread_read`/`message_thread_unread`, badges et marquage automatique à l'ouverture web/mobile ; notification in-app `message_received` aux autres participants à chaque nouveau message, dédoublonnée par fil tant qu'elle n'est pas lue, push best-effort via le socle lot 18) · lot 23 ✓ (export comptable CSV du journal des paiements : route `app/api/schools/[schoolId]/accounting/export`, période `from`/`to` inclusive optionnelle, paiements annulés conservés et marqués `voided` avec date/motif, accès direction/comptable + RLS, formulaire d'export sur la page Paiements) · lot 24 ✓ (export comptable CSV des factures / impayés : route `app/api/schools/[schoolId]/accounting/invoices/export`, une ligne par facture avec montant, payé hors annulés, reste dû, échéance, statut et date de facturation, filtre `only=all|outstanding`, accès direction/comptable + RLS, formulaire d'export sur la page Factures) · lot 25 ✓ (notification `message_received` → conversation : lien web sur la page Notifications via l'action `openNotificationThreadAction` qui marque la notification lue et redirige vers la messagerie `?view=<fil>` après contrôle RLS `canReadThread` (retour à la liste si fil illisible), navigation mobile vers `MessageThreadScreen` depuis la liste des notifications avec avis « Conversation introuvable. » si le fil n'est plus accessible) · lot 26 ✓ (pièces jointes de la messagerie : bucket privé `message-attachments` + table `message_attachments` (RLS participants, immuables, FK fil/message), 3 fichiers max de 5 Mo en PDF/PNG/JPEG/WEBP accompagnant un message texte, envoi web (formulaires réponse/nouvelle conversation, `bodySizeLimit` 16 Mo) et mobile (sélecteur de fichiers, envoi Storage + métadonnées), liens signés de courte durée affichés dans les fils web et mobile, nettoyage des objets en cas d'échec) · lot 27 ✓ (suites pièces jointes : notification `message_received` indiquant le nombre de pièces jointes via `messageNotificationBody` (borne 200 caractères conservée), ouverture de conversation mobile avec pièces jointes (obligatoirement accompagnées d'un texte, `attachmentsNeedBody`), mêmes limites 3 fichiers / 5 Mo / formats PDF-PNG-JPEG-WEBP) · lot 28 ✓ (lecture inline des images : `isImageAttachment` (web/mobile, PNG/JPEG/WEBP uniquement), miniatures des pièces jointes image dans les fils web (lien signé ouvert au clic, PDF en pastille 📎 inchangé) et mobile (`_AttachmentThumbnail`, fallback icône image cassée si URL expirée, PDF en pastille), helper pur testé côté serveur et mobile).