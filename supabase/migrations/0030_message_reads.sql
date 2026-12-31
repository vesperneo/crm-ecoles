-- Lot 22c — état lu/non-lu de la messagerie.
-- Un accusé de lecture par fil et par utilisateur (`last_read_at`). Les
-- écritures passent uniquement par les RPC `mark_thread_read` (horodatage
-- serveur) et la lecture des compteurs par `message_thread_unread` ; les
-- deux vérifient `is_thread_participant` côté base. Un non-participant
-- n'obtient aucun compteur et ne peut pas marquer un fil comme lu.

create table public.message_reads (
  thread_id uuid not null,
  user_id uuid not null references auth.users (id) on delete cascade,
  school_id uuid not null,
  last_read_at timestamptz not null default now(),
  primary key (thread_id, user_id),
  constraint message_reads_thread_fk
    foreign key (thread_id, school_id)
    references public.message_threads (id, school_id) on delete cascade
);

create index message_reads_user_idx
  on public.message_reads (school_id, user_id);

alter table public.message_reads enable row level security;

revoke all on table public.message_reads from anon, authenticated;
-- Lecture seule pour le client : chaque utilisateur ne voit que ses propres
-- accusés (et seulement tant qu'il est participant du fil).
grant select on table public.message_reads to authenticated;
grant all on public.message_reads to service_role;

create policy message_reads_select_own on public.message_reads
  for select to authenticated
  using (
    user_id = (select auth.uid())
    and public.is_thread_participant(thread_id)
  );

-- Marque le fil comme lu jusqu'à maintenant (heure serveur). Refuse les
-- non-participants et les fils inexistants avec la même erreur.
create function public.mark_thread_read(p_thread uuid)
returns void
language plpgsql
security definer
set search_path = ''
as $$
declare
  v_user_id uuid := auth.uid();
  v_school_id uuid;
begin
  if v_user_id is null then
    raise exception 'thread_not_found';
  end if;

  select t.school_id
    into v_school_id
    from public.message_threads t
   where t.id = p_thread
     and public.is_thread_participant(t.id);

  if v_school_id is null then
    raise exception 'thread_not_found';
  end if;

  insert into public.message_reads (thread_id, user_id, school_id, last_read_at)
  values (p_thread, v_user_id, v_school_id, now())
  on conflict (thread_id, user_id) do update
    set last_read_at = greatest(
      public.message_reads.last_read_at,
      excluded.last_read_at
    );
end;
$$;

revoke all on function public.mark_thread_read(uuid) from public, anon;
grant execute on function public.mark_thread_read(uuid) to authenticated;

-- Compteurs non lus par fil pour l'utilisateur courant dans une école :
-- messages des autres (y compris expéditeur supprimé) postérieurs au dernier
-- accusé de lecture ; sans accusé, tous les messages des autres comptent.
create function public.message_thread_unread(p_school uuid)
returns table (thread_id uuid, unread_count integer)
language sql
stable
security definer
set search_path = ''
as $$
  select
    t.id as thread_id,
    (
      select count(*)::integer
      from public.messages m
      left join public.message_reads r
        on r.thread_id = t.id
       and r.user_id = auth.uid()
      where m.thread_id = t.id
        and m.school_id = t.school_id
        and m.sender_id is distinct from auth.uid()
        and (r.last_read_at is null or m.created_at > r.last_read_at)
    ) as unread_count
  from public.message_threads t
  where t.school_id = p_school
    and auth.uid() is not null
    and public.is_thread_participant(t.id);
$$;

revoke all on function public.message_thread_unread(uuid) from public, anon;
grant execute on function public.message_thread_unread(uuid) to authenticated;
