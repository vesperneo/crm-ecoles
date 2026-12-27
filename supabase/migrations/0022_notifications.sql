-- Lot 12 — Notifications in-app : socle schéma.
-- Les notifications sont générées par le système (serveur, service role) :
-- aucune politique INSERT pour `authenticated`. Chaque utilisateur lit et
-- marque comme lues SES PROPRES notifications ; le contenu est immuable
-- (seul `read_at` évolue). Le push FCM (lot 12b) réutilisera cette table.

create table public.notifications (
  id uuid primary key default gen_random_uuid(),
  school_id uuid not null references public.schools (id) on delete cascade,
  user_id uuid not null references auth.users (id) on delete cascade,
  type text not null check (btrim(type) <> ''),
  title text not null check (btrim(title) <> ''),
  body text,
  payload jsonb not null default '{}'::jsonb,
  read_at timestamptz,
  created_by uuid references auth.users (id) on delete set null,
  created_at timestamptz not null default now()
);

create index notifications_user_idx
  on public.notifications (school_id, user_id, created_at desc);

alter table public.notifications enable row level security;

revoke all on table public.notifications from anon, authenticated;
grant select, update on table public.notifications to authenticated;
grant all on public.notifications to service_role;

-- Chaque utilisateur ne voit que ses propres notifications.
create policy notifications_select_own on public.notifications
  for select to authenticated
  using (user_id = (select auth.uid()));

-- Chaque utilisateur ne peut mettre à jour que ses propres notifications
-- (le trigger ci-dessous limite le champ modifiable à `read_at`).
create policy notifications_update_own on public.notifications
  for update to authenticated
  using (user_id = (select auth.uid()))
  with check (user_id = (select auth.uid()));

-- Contenu immuable : school/user/type/title/body/payload/created_by/created_at
-- ne peuvent pas changer ; seul `read_at` est modifiable (marquer comme lu).
create function public.protect_notification_content()
returns trigger
language plpgsql
security definer
set search_path = ''
as $$
begin
  if new.school_id is distinct from old.school_id
    or new.user_id is distinct from old.user_id
    or new.type is distinct from old.type
    or new.title is distinct from old.title
    or new.body is distinct from old.body
    or new.payload is distinct from old.payload
    or new.created_by is distinct from old.created_by
    or new.created_at is distinct from old.created_at
  then
    raise exception 'notification_immutable' using errcode = '23514';
  end if;

  return new;
end;
$$;

revoke all on function public.protect_notification_content() from public, anon;
grant execute on function public.protect_notification_content() to authenticated;

create trigger notifications_protect_content
  before update on public.notifications
  for each row execute function public.protect_notification_content();