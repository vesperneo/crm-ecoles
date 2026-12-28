-- Lot 18 — Push FCM : tokens d'appareils.
-- Un utilisateur enregistre les tokens FCM de ses appareils (android/ios/web)
-- pour recevoir les notifications en push. Chaque utilisateur gère SES tokens
-- (RLS) ; le serveur (service_role) les lit pour pousser aux destinataires.

create table public.device_tokens (
  id uuid primary key default gen_random_uuid(),
  user_id uuid not null references auth.users (id) on delete cascade,
  platform text not null check (platform in ('android', 'ios', 'web')),
  token text not null check (btrim(token) <> ''),
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now(),
  unique (user_id, token)
);

create index device_tokens_user_idx on public.device_tokens (user_id);

alter table public.device_tokens enable row level security;

revoke all on table public.device_tokens from anon, authenticated;
grant select, insert, update, delete on table public.device_tokens to authenticated;
grant all on public.device_tokens to service_role;

-- Un utilisateur ne voit/gère que ses propres tokens.
create policy device_tokens_own on public.device_tokens
  for all to authenticated
  using (user_id = (select auth.uid()))
  with check (user_id = (select auth.uid()));