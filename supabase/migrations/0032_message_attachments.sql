-- Lot 26 — Pièces jointes de la messagerie.
-- Un message peut porter jusqu'à 3 pièces jointes (PDF, PNG, JPEG, WEBP,
-- 5 Mo chacune), stockées dans le bucket privé `message-attachments` sous
-- `{school_id}/{thread_id}/{attachment_id}`. Les lignes et les objets ne sont
-- lisibles que par les participants du fil (mêmes règles que les messages) et
-- sont immuables : aucune politique/grant update ou delete pour authenticated.

insert into storage.buckets (id, name, public, file_size_limit, allowed_mime_types)
values (
  'message-attachments',
  'message-attachments',
  false,
  5000000,
  array['application/pdf', 'image/png', 'image/jpeg', 'image/webp']
)
on conflict (id) do nothing;

-- Nécessaire pour la FK (message_id, thread_id) : un message n'appartient qu'à
-- un seul fil.
alter table public.messages
  add constraint messages_id_thread_key unique (id, thread_id);

create table public.message_attachments (
  id uuid primary key default gen_random_uuid(),
  school_id uuid not null,
  thread_id uuid not null,
  message_id uuid not null,
  file_name text not null
    check (btrim(file_name) <> '' and char_length(file_name) <= 200),
  mime_type text not null
    check (mime_type in (
      'application/pdf',
      'image/png',
      'image/jpeg',
      'image/webp'
    )),
  size_bytes integer not null
    check (size_bytes > 0 and size_bytes <= 5000000),
  storage_path text not null unique,
  created_by uuid references auth.users (id) on delete set null,
  created_at timestamptz not null default now(),
  constraint message_attachments_thread_fk
    foreign key (thread_id, school_id)
    references public.message_threads (id, school_id) on delete cascade,
  constraint message_attachments_message_fk
    foreign key (message_id, thread_id)
    references public.messages (id, thread_id) on delete cascade
);

create index message_attachments_message_idx
  on public.message_attachments (message_id);
create index message_attachments_thread_idx
  on public.message_attachments (school_id, thread_id);

alter table public.message_attachments enable row level security;

revoke all on table public.message_attachments from anon, authenticated;
grant select, insert on table public.message_attachments to authenticated;
grant all on public.message_attachments to service_role;

create policy message_attachments_select_participant
  on public.message_attachments
  for select to authenticated
  using (public.is_thread_participant(thread_id));

create policy message_attachments_insert_participant
  on public.message_attachments
  for insert to authenticated
  with check (
    created_by = (select auth.uid())
    and public.is_thread_participant(thread_id)
    and exists (
      select 1
      from public.messages m
      where m.id = message_id
        and m.thread_id = thread_id
        and m.school_id = school_id
    )
  );

-- Chemin d'objet : `{school_id}/{thread_id}/{attachment_id}`. L'accès est
-- réservé aux participants du fil, et le préfixe école doit correspondre.
create function public.can_access_message_attachment(p_name text)
returns boolean
language sql
stable
security definer
set search_path = ''
as $$
  select exists (
    select 1
    from public.message_threads t
    where t.id::text = split_part(p_name, '/', 2)
      and t.school_id::text = split_part(p_name, '/', 1)
      and public.is_thread_participant(t.id)
  );
$$;

revoke all on function public.can_access_message_attachment(text)
  from public, anon;
grant execute on function public.can_access_message_attachment(text)
  to authenticated;

create policy message_attachments_storage_select on storage.objects
  for select to authenticated
  using (
    bucket_id = 'message-attachments'
    and public.can_access_message_attachment(name)
  );

create policy message_attachments_storage_insert on storage.objects
  for insert to authenticated
  with check (
    bucket_id = 'message-attachments'
    and public.can_access_message_attachment(name)
  );
